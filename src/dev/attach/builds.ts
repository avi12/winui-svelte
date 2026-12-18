import type { DevBuildConfig, TaskDevBuildConfig, ViteDevBuildConfig } from "#src/config/define-config.js";
import { errorOf } from "#src/vite/compile/diagnostics.js";

/** A build the dev run owns, until it stops it. */
interface RunningBuild {
  close(): Promise<void>;
}

function logTo(name: string) {
  return (line: string) => {
    process.stderr.write(`${name}: ${line}\n`);
  };
}

const STOPPED: RunningBuild = { close: () => Promise.resolve() };

async function watchVite({ root, build: { name, vite } }: { readonly root: string; readonly build: ViteDevBuildConfig }) {
  const log = logTo(name);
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
    log("built once; its config turned watching off");
    return STOPPED;
  }

  output.on("event", async event => {
    if (event.code === "BUNDLE_END") {
      log(`built in ${event.duration} ms`);
      await event.result.close();
      return;
    }

    if (event.code === "ERROR") {
      log(event.error.message);
      await event.result.close();
    }
  });
  return output satisfies RunningBuild;
}

function runTask({ name, run }: TaskDevBuildConfig) {
  const log = logTo(name);
  const stop = new AbortController();
  // A task that fails is reported and left ended; the dev run and its other builds go on
  const ended = Promise.resolve()
    .then(() => run({
      signal: stop.signal,
      log
    }))
    .then(() => {
      if (!stop.signal.aborted) {
        log("ended on its own");
      }
    })
    .catch((error: unknown) => log(`failed: ${errorOf(error).message}`));
  return {
    async close() {
      stop.abort();
      await ended;
    }
  } satisfies RunningBuild;
}

/**
 * Starts the builds of `dev.builds`: a Vite config in watch mode, or a task
 * of the app's own (`run({ signal, log })`) that runs until the dev run stops.
 *
 * @param root - The app's folder, where a Vite build runs from unless it names its own `root`.
 * @param builds - The builds.
 * @returns A function that stops them all, aborting the tasks and closing the watchers.
 */
export async function startBuilds({ root, builds }: { readonly root: string; readonly builds: readonly DevBuildConfig[] }) {
  const running = await Promise.all(
                          builds.map(build => "run" in build ? runTask(build) : watchVite({
    root,
    build
  }))
                        );
  return async () => {
    await Promise.all(running.map(build => build.close()));
  };
}
