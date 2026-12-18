import { onDevRunChange } from "#src/dev/attach/follow-dev-run.js";
import { devThreadSource } from "#src/dev/workers/dev-entries.js";
import type { DevThread } from "#src/dev/workers/dev-run-file.js";
import { portLine } from "#src/vite/dev/runner.js";
import type { RunnerLine } from "#src/vite/dev/swap/hmr-hooks.js";
import { connectModulePipe, ModuleEnvironmentName } from "./module-pipe.ts";

/**
 * A thread's module runner that follows the dev runs for as long as the
 * thread runs: when a run ends the thread keeps the code it last ran, and when
 * another starts (a dev server restarted, say) the runner's line moves to its
 * pipe and every loaded module is fetched again, so only the modules that
 * differ swap, keeping the window and its state.
 */

/** A line whose other end can change: what the runner sends goes to the current one, and every line it was given reaches it. */
export function switchableLine(first: RunnerLine) {
  let current = first;
  let handler: ((message: unknown) => void) | undefined;
  return {
    line: {
      send(payload) {
        current.send(payload);
      },
      listen(listener) {
        handler = listener;
        current.listen(listener);
      }
    } satisfies RunnerLine,
    switchTo(next: RunnerLine) {
      current = next;

      if (handler !== undefined) {
        next.listen(handler);
      }
    }
  };
}

/** The line to the dev module server over a dev run's pipe. */
export function pipeLine(pipe: string) {
  return portLine(
           connectModulePipe({
    name: pipe,
    environment: ModuleEnvironmentName.WINDOW
  })
         );
}

/**
 * Moves a thread's runner to each dev run that starts later, and calls
 * `onEnded` when the run it follows ends.
 */
export function followDevRuns({ thread, pipe, switchTo, revalidate, onEnded }: {
  readonly thread: DevThread;
  /** The pipe the runner is on now, if any. */
  readonly pipe: string | undefined;
  readonly switchTo: (next: RunnerLine) => void;
  readonly revalidate: () => Promise<void>;
  readonly onEnded?: (() => void) | undefined;
}) {
  let current = pipe;
  return onDevRunChange(() => {
    const next = devThreadSource(thread)?.pipe;
    if (next === current) {
      return;
    }

    current = next;

    if (next === undefined) {
      onEnded?.();
      return;
    }

    switchTo(pipeLine(next));
    revalidate().catch((error: unknown) => process.stderr.write(`dev: the ${thread} thread could not take the dev run's modules: ${String(error)}\n`));
  });
}
