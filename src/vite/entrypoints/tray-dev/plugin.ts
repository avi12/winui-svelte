import { parseTrayReply, requestTrayUpdate, trayPipeName } from "./client.ts";
import type { TrayReply } from "./protocol.ts";
import { trayDevelopment, trayFiles, trayLifecycle, updateTray } from "./updates.ts";
import type { TrayLink } from "./updates.ts";
import { TRAY_BUNDLE_FILE } from "#src/tray/icon/tray-manifest.js";
import { buildTray } from "#src/vite/entrypoints/tray/build-tray.js";
import { discoverEntrypoints, Entrypoint } from "#src/vite/entrypoints/discover.js";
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
 * runs it as a process of its own; a change to any module the entrypoint
 * imports rebuilds it and the running process loads it again, over a named
 * pipe. An entrypoint added while the server runs starts the tray. A build that
 * fails leaves the running tray as it is. Does nothing when the app has no tray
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
      const link: TrayLink = {
        request: () => requestTrayUpdate(pipeName),
        start: () => startTrayProcess(outDirectory)
      };
      const lifecycle = trayLifecycle({
        discover: () => discoverEntrypoints(root)[Entrypoint.TRAY],
        develop(file) {
          const files = trayFiles(file);
          return trayDevelopment({
            build: () => buildTray({
              root,
              file,
              outDirectory,
              // The running tray reads its icons from here: never emptied under it.
              isFirst: false,
              isMinified: false,
              development: {
                pipeName
              },
              onModules: files.replace
            }),
            async apply() {
              const reply = await updateTray(link);
              if (!reply.ok) {
                logger.error(`tray entrypoint: ${reply.error}; the change is pending`);
              }
            },
            isTrayFile: files.has
          });
        }
      });
      function report(error: unknown) {
        logger.error(`tray entrypoint: ${String(error)}`);
      }

      function onEvent(changed: string) {
        lifecycle.changed(path.normalize(changed)).catch(report);
      }

      server.watcher.on("change", onEvent);
      server.watcher.on("add", onEvent);
      server.watcher.on("unlink", onEvent);
      lifecycle.begin().catch(report);
    }
  };
  return plugin;
}
