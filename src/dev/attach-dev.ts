import type { DevBuildConfig } from "#src/config/define-config.js";
import { modulePipeName } from "#src/vite/dev/workers/module-pipe.js";
import { once } from "node:events";
import { applyAllocatorDefaults } from "./allocator-defaults.ts";
import { publishDevConfig } from "./workers/publish-config.ts";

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

async function watchBuild({ root, build: { name, vite } }: { readonly root: string; readonly build: DevBuildConfig }) {
  const { build, mergeConfig } = await import("vite");
  const output = await build(
    mergeConfig({
      root,
      configFile: false,
      logLevel: "warn",
      build: {
        watch: {}
      }
    }, vite)
  );
  if (!("on" in output)) {
    log(`${name}: built once; its config turned watching off`);
    return undefined;
  }

  output.on("event", async event => {
    if (event.code === "BUNDLE_END") {
      log(`${name}: built in ${event.duration} ms`);
      await event.result.close();
      return;
    }

    if (event.code === "ERROR") {
      log(`${name}: ${event.error.message}`);
      await event.result.close();
    }
  });
  return output;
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
 * `dev.builds` in watch mode, and the dev run file, which names the pipe and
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
    ...configFile === undefined ? {} : { configFile },
    ...isNative === undefined ? {} : { isNative },
    pipe
  });
  const { config: { dev }, unpublish } = await publishDevConfig({
    root,
    moduleServer: pipe
  });
  const watchers = await Promise.all(
                           (dev?.builds ?? []).map(build => watchBuild({
    root,
    build
  }))
                         );
  log(`dev: attached to ${root}; the app the OS starts loads its threads from ${pipe}`);
  await stopped(signal);
  await Promise.all(watchers.map(watcher => watcher?.close()));
  await server.close();
  unpublish();
  return 0;
}
