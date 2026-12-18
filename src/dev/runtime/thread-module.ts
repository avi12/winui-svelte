import { devThreadSource } from "#src/dev/workers/dev-entries.js";
import type { DevThread } from "#src/dev/workers/dev-run-file.js";

/** What `loadThreadModule` takes. */
export interface LoadThreadModuleOptions<TModule> {
  /** Which thread this is: `"main"` (the host's) or `"ui"` (the UI thread's worker). */
  readonly thread: DevThread;

  /** Loads the thread's bundled code, as a production run does: `() => import("./window-thread.js")`. */
  readonly bundled: () => Promise<TModule>;
}

/**
 * Loads a thread's code: from the dev run when one is published for this app
 * (`winui dev --attach` or `startDev({ attach: true })`), else its bundle. In
 * a dev run the thread gets a module runner of its own, connected to the dev
 * module server over the run's pipe, and imports the thread's source
 * (`dev.threads`) through it, so a saved file swaps in place in the running
 * thread, as in `startDev`'s window. Call it once in each thread; outside a
 * dev run it costs one `existsSync` (none in a bundle without an app id).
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
export async function loadThreadModule<TModule>({ thread, bundled }: LoadThreadModuleOptions<TModule>) {
  const source = devThreadSource(thread);
  if (source === undefined) {
    return bundled();
  }

  // Loaded only in a dev run, so a bundle never evaluates the module runner
  const [{ createWindowModuleRunner }, pipes] = await Promise.all([
    import("#src/vite/dev/runner.js"),
    import("#src/vite/dev/workers/module-pipe.js")
  ]);
  const { runner } = createWindowModuleRunner(
    pipes.connectModulePipe({
      name: source.pipe,
      environment: pipes.ModuleEnvironmentName.WINDOW
    })
  );
  return runner.import<TModule>(source.file.replaceAll("\\", "/"));
}
