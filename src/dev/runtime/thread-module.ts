import { onDevRunChange } from "#src/dev/attach/follow-dev-run.js";
import { devThreadSource } from "#src/dev/workers/dev-entries.js";
import type { DevThread } from "#src/dev/workers/dev-run-file.js";
import { ThreadFormat } from "#src/vite/runner-format/thread-format.js";
import path from "node:path";
import { fileURLToPath } from "node:url";

declare global {
  /** How `winui build` shipped the threads (`build.threadFormat`), which it writes into the bundle; undeclared elsewhere. */
  var __WINUI_THREAD_FORMAT__: string | undefined;
}

/** What `loadThreadModule` takes. */
export interface LoadThreadModuleOptions<TModule> {
  /** Which thread this is: `"main"` (the host's) or `"ui"` (the UI thread's worker). */
  readonly thread: DevThread;

  /** Loads the thread's bundled code, as a production run does: `() => import("./window-thread.js")`. */
  readonly bundled: () => Promise<TModule>;

  /** The folder of the bundle, whose `node_modules` holds the projection the host loaded; this file's folder by default. */
  readonly folder?: string;
}

/**
 * Loads a thread's code: from the dev run when one is published for this app
 * (`winui dev --attach` or `startDev({ attach: true })`), else from the
 * runner format a build wrote (`build.threadFormat: "runner"`), else its
 * bundle. In a dev run or a runner-format build the thread gets a module
 * runner of its own, which imports the thread's source (`dev.threads`): from
 * the run's pipe, or from the build's files, as the dev server answered them
 * when the app was built; a saved file swaps in place as in `startDev`'s
 * window. The runner follows the dev runs for as long as the thread runs:
 * when a run ends the thread keeps the code it last ran, and a run that
 * starts later (a dev server restarted) takes it over, and the modules whose
 * source changed since swap in place, keeping the window and its state. A
 * thread loaded from its bundle cannot swap: a run that starts after it is
 * logged and takes it over only from its next start. Call it once in each thread; outside a dev run it costs one
 * `existsSync` (none in a bundle without an app id).
 *
 * ```ts
 * const thread = await loadThreadModule({
 *   thread: "ui",
 *   bundled: () => import("./window-thread.js")
 * });
 * ```
 *
 * @param options - The thread and how to load its bundle.
 * @returns The thread's module.
 */
export async function loadThreadModule<TModule>({ thread, bundled, folder = path.dirname(fileURLToPath(import.meta.url)) }: LoadThreadModuleOptions<TModule>) {
  // A build of the default format drops this branch
  const isRunnerFormat = typeof __WINUI_THREAD_FORMAT__ === "string" && __WINUI_THREAD_FORMAT__ === ThreadFormat.RUNNER;
  if (isRunnerFormat) {
    const { loadSwappableThread } = await import("#src/vite/runner-format/thread.js");
    return loadSwappableThread({
      thread,
      // The bundle's folder, where the build wrote the runner format
      folder,
      bundled
    });
  }

  const source = devThreadSource(thread);
  if (source === undefined) {
    // Its bundle has no module boundaries a dev run could swap, so a later run is only named
    const stopFollowing = onDevRunChange(() => {
      const isServed = devThreadSource(thread) !== undefined;
      if (isServed) {
        stopFollowing();
        process.stderr.write(
          `dev: a dev run started after the ${thread} thread loaded its bundle; restart the app to load the thread from it, or build it with build.threadFormat "runner"
`
        );
      }
    });
    return bundled();
  }

  // Loaded only in a dev run, so a bundle never evaluates the module runner
  const [{ createLineModuleRunner }, follow, { keepShippedProjection }] = await Promise.all([
    import("#src/vite/dev/runner.js"),
    import("#src/vite/dev/workers/followed-runner.js"),
    import("#src/vite/runner-format/one-projection.js")
  ]);
  // The host decides: code the dev run serves must see the projection the bundle loaded, not the checkout's
  keepShippedProjection(folder);
  const { line, switchTo } = follow.switchableLine(follow.pipeLine(source.pipe));
  const { runner, revalidate } = createLineModuleRunner({ line });
  // A run that ends leaves the thread its code; one that starts later takes it over in place
  follow.followDevRuns({
    thread,
    pipe: source.pipe,
    switchTo,
    revalidate
  });
  return runner.import<TModule>(source.file.replaceAll("\\", "/"));
}
