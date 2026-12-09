import { parseTrayReply, requestTrayUpdate, trayPipeName } from "./client.ts";
import type { TrayReply } from "./protocol.ts";
import { trayDevelopment, updateTray } from "./updates.ts";
import type { TrayLink } from "./updates.ts";
import { TRAY_BUNDLE_FILE } from "#src/tray/icon/tray-manifest.js";
import { buildTray } from "#src/vite/entrypoints/tray/build-tray.js";
import { discoverEntrypoints, Entrypoint, isInsideFolder } from "#src/vite/entrypoints/discover.js";
import { spawn } from "node:child_process";
import path from "node:path";
import type { Plugin } from "vite";

const DEV_FOLDER = ".winui";
const TRAY_FOLDER = "tray";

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
 * Under the dev server, builds `entrypoints/tray.ts` into `.winui/tray` and
 * runs it as a process of its own; a change to the file rebuilds it and the
 * running process loads it again, over a named pipe. Does nothing when the app has no tray entrypoint,
 * and nothing in a production build.
 */
export function trayDevelopmentPlugin() {
  const plugin: Plugin = {
    name: "winui-svelte:tray-development",
    apply: "serve",
    configureServer(server) {
      const { root, logger } = server.config;
      const file = discoverEntrypoints(root)[Entrypoint.TRAY];
      const hasTray = file !== undefined;
      if (!hasTray) {
        return;
      }

      const outDirectory = path.join(root, DEV_FOLDER, TRAY_FOLDER);
      const pipeName = trayPipeName(outDirectory);
      const link: TrayLink = {
        request: () => requestTrayUpdate(pipeName),
        start: () => startTrayProcess(outDirectory)
      };
      const isFolderEntry = path.basename(file, path.extname(file)) === "index";
      const folder = path.dirname(file);
      const development = trayDevelopment({
        build: () => buildTray({
          root,
          file,
          outDirectory,
          // The running tray reads its icons from here: never emptied under it.
          isFirst: false,
          isMinified: false,
          development: {
             pipeName 
          }
        }),
        async apply() {
          const reply = await updateTray(link);
          if (!reply.ok) {
            logger.error(`tray entrypoint: ${reply.error}; the change is pending`);
          }
        },
        isTrayFile: changed => changed === file || isFolderEntry && isInsideFolder({
          folder,
          file: changed
        })
      });
      function report(error: unknown) {
        logger.error(`tray entrypoint: ${String(error)}`);
      }

      server.watcher.on("change", changed => {
        development.changed(path.normalize(changed)).catch(report);
      });
      development.start().catch(report);
    }
  };
  return plugin;
}
