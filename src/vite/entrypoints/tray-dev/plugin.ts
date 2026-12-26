import { parseTrayReply, requestTrayRemoval, requestTrayUpdate, trayPipeName } from "./client.ts";
import { trayFiles } from "./files.ts";
import type { TrayReply } from "./protocol.ts";
import { trayDevelopment, updateTray } from "./updates.ts";
import type { TrayLink } from "./updates.ts";
import { TRAY_BUNDLE_FILE } from "#src/tray/icon/tray-manifest.js";
import { buildTray } from "#src/vite/entrypoints/tray/build-tray.js";
import { discoverEntrypoints, Entrypoint, entrypointCandidates } from "#src/vite/entrypoints/discover.js";
import { isInsideFolder, packageFolders } from "#src/vite/hot-swap/package-folders.js";
import { spawn } from "node:child_process";
import path from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import type { Plugin } from "vite";

const DEV_FOLDER = ".winui";
const TRAY_FOLDER = "tray";
const DEPENDENCIES_FOLDER = "node_modules";
// Between the two events of a file that moves
const MOVE_MILLISECONDS = 200;

// The app's own files outside its folder, which the server watches only when asked to
function outsideFiles({ root, files }: {
  readonly root: string;
  readonly files: readonly string[];
}) {
  const known = [root, ...packageFolders()];
  return files.filter(file => {
    const isDependency = file.split("/").includes(DEPENDENCIES_FOLDER);
    return !isDependency && !known.some(folder => isInsideFolder({
      folder,
      file
    }));
  });
}

function startTrayProcess(outDirectory: string) {
  const child = spawn(process.execPath, [path.join(outDirectory, TRAY_BUNDLE_FILE)], {
    cwd: outDirectory,
    detached: true,
    stdio: ["ignore", "ignore", "ignore", "ipc"],
    windowsHide: true
  });
  child.unref();
  return new Promise<TrayReply>((resolve, reject) => {
    child.once("error", reject);
    child.once("message", message => resolve(parseTrayReply(message)));
    child.once("exit", code => resolve({
      ok: false,
      error: `the tray ended with code ${code} before it answered`
    }));
  });
}

/**
 * Under the dev server, builds the tray entrypoint into `.winui/tray` and runs
 * it as a process of its own; a change to any module the entrypoint imports
 * rebuilds it and the running process loads it again, over a named pipe. An
 * entrypoint added while the server runs starts the tray, one that moves is
 * followed, and one that is deleted takes the tray away. A build that fails
 * leaves the running tray as it is. Does nothing while the app has no tray
 * entrypoint, and nothing in a production build.
 */
export function trayDevelopmentPlugin() {
  const plugin: Plugin = {
    name: "winui-svelte:tray-development",
    apply: "serve",
    configureServer(server) {
      const { root, logger } = server.config;
      const outDirectory = path.join(root, DEV_FOLDER, TRAY_FOLDER);
      const pipeName = trayPipeName(outDirectory);
      const candidates = entrypointCandidates({
        root,
        name: Entrypoint.TRAY
      });
      const files = trayFiles(candidates);
      const link: TrayLink = {
        request: () => requestTrayUpdate(pipeName),
        start: () => startTrayProcess(outDirectory)
      };

      function said(reply: TrayReply | null) {
        if (reply?.ok === false) {
          logger.error(`tray entrypoint: ${reply.error}; the change is pending`);
        }
      }

      const development = trayDevelopment({
        discover: () => discoverEntrypoints(root)[Entrypoint.TRAY],
        settle: () => sleep(MOVE_MILLISECONDS),
        build: file => buildTray({
          root,
          file,
          outDirectory,
          // The running tray reads its icons from here: never emptied under it.
          isFirst: false,
          isMinified: false,
          development: {
            pipeName
          },
          onFiles(read) {
            files.update(read);
            const outside = outsideFiles({
              root,
              files: read.files
            });
            server.watcher.add(outside);
          }
        }),
        apply: async () => said(await updateTray(link)),
        remove: async () => said(await requestTrayRemoval(pipeName)),
        isTrayFile: files.has
      });

      function report(error: unknown) {
        logger.error(`tray entrypoint: ${String(error)}`);
      }

      for (const event of ["change", "add", "unlink"] as const) {
        server.watcher.on(event, file => {
          development.changed(file).catch(report);
        });
      }

      development.start().catch(report);
    }
  };
  return plugin;
}
