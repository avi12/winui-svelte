import { modulePipeName } from "#src/vite/dev/workers/module-pipe.js";
import { once } from "node:events";
import { applyAllocatorDefaults } from "#src/dev/allocator-defaults.js";
import { moduleServerConfig, publishDevConfig } from "#src/dev/workers/publish-config.js";
import { startBuilds } from "./builds.ts";

/** What `startDev({ attach: true })` serves: an app's modules for the app the OS starts, with no window of its own. */
export interface AttachDevOptions {
  /** The folder of the app's sources and `winui.config.ts`. */
  root: string;

  /** Starts no app: the dev run waits for the app the OS starts (`loadThreadModule`). */
  attach: true;

  /** The app's Vite config, whose plugins should include `winuiSvelte()`; the plugin's defaults serve without one. */
  configFile?: string;

  /** Modules Node loads itself rather than Vite: an app's own native modules. */
  isNative?: (file: string) => boolean;

  /** Ends the run; by default Ctrl+C or a termination signal does. */
  signal?: AbortSignal;
}

const STOP_SIGNALS = ["SIGINT", "SIGTERM", "SIGBREAK"] as const;

function log(line: string) {
  process.stderr.write(`${line}\n`);
}

function stopped(signal: AbortSignal | undefined) {
  if (signal !== undefined) {
    return once(signal, "abort");
  }

  return new Promise<void>(resolve => {
    function stop() {
      for (const name of STOP_SIGNALS) {
        process.off(name, stop);
      }

      resolve();
    }

    for (const name of STOP_SIGNALS) {
      process.once(name, stop);
    }
  });
}

/**
 * An attached dev run: the module server on a named pipe, the builds of
 * `dev.builds` (Vite configs in watch mode, tasks until it stops), and the dev run file, which names the pipe and
 * the threads, so that the app the OS starts loads its threads from here
 * (`loadThreadModule`). It launches nothing.
 *
 * @param options - The app's folder and how to serve it.
 * @returns The exit code, once the run is stopped and its server, builds and file are gone.
 */
export async function startAttachedDev({ root, configFile, isNative, signal }: AttachDevOptions) {
  const pipe = modulePipeName();
  applyAllocatorDefaults(process.env);
  const { startModuleServer } = await import("#src/vite/dev/server.js");
  const server = await startModuleServer({
    root,
    ...await moduleServerConfig({
      root,
      configFile
    }),
    ...isNative === undefined ? {} : { isNative },
    pipe
  });
  const { config: { dev }, unpublish } = await publishDevConfig({
    root,
    moduleServer: pipe
  });
  const stopBuilds = await startBuilds({
    root,
    builds: dev?.builds ?? []
  });
  log(`dev: attached to ${root}; the app the OS starts loads its threads from ${pipe}`);
  await stopped(signal);
  await stopBuilds();
  await server.close();
  unpublish();
  return 0;
}
