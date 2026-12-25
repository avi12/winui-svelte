import { errorOf } from "#src/vite/compile/diagnostics.js";
import type { DevSwapReport } from "#src/dev/runtime/swap-report.js";
import { noteUnswappable, rollBackSwap } from "#src/dev/runtime/swap-report.js";
import type { SwapListener } from "#src/vite/hot-swap/swapping-runner.js";
import path from "node:path";

// The stack frame of the module's own code: `file:line:column`.
const framePosition = /:(\d+):(\d+)\)?$/u;

/** Where in `file` an error was thrown, as `file:line:column`, from its stack. */
function locationOf({ file, error }: {
  file: string;
  error: unknown;
}) {
  const stack = error instanceof Error ? error.stack ?? "" : "";
  const name = path.basename(file);
  const frame = stack.split("\n").find(line => line.includes(name) && framePosition.test(line));
  const position = frame === undefined ? null : framePosition.exec(frame);
  if (position === null) {
    return file;
  }

  return `${path.normalize(file)}:${position[1]}:${position[2]}`;
}

/**
 * What a module runner gathers while a hot update applies: the files that
 * evaluated again, the closures re-pointed, and the failures already reported
 * (so Vite's own line for the same error is left out). `window` and the dev
 * workers each read it after the update to build their report.
 */
export function createSwapCollector({ log, subject, onRolledBack }: {
  readonly log: (line: string) => void;

  /** Who goes on with the old code when a swap fails: "the window", "the worker". */
  readonly subject: string;

  /** Called for each swap that failed and was rolled back, after the report. */
  readonly onRolledBack?: (rollback: {
    readonly file: string;
    readonly error: Error;
  }) => void;
}) {
  const swapped = new Set<string>();
  let closures: DevSwapReport["closures"];
  const reported = new WeakSet<Error>();
  const listener: SwapListener = {
    onSwapped(file) {
      swapped.add(file);
    },
    onClosures(report) {
      let repointed = closures?.repointed ?? 0;
      for (const item of report.repointed) {
        repointed += item.closures;
      }

      closures = {
        repointed,
        total: (closures?.total ?? 0) + report.sites,
        sites: [...closures?.sites ?? [], ...report.repointed]
      };
      for (const { site, reason } of [...report.kept, ...report.unswappable]) {
        noteUnswappable({
          subject: site,
          reason
        });
      }
    },
    onFailed({ file, error }) {
      const failure = errorOf(error);
      reported.add(failure);
      rollBackSwap({
        modules: [file],
        error: failure
      });
      const location = locationOf({
        file,
        error: failure
      });
      log(`${location}: ${failure.message}\nthe swap was not applied; ${subject} goes on with the code it had`);
      onRolledBack?.({
        file,
        error: failure
      });
    }
  };
  return {
    listener,
    reported,
    /** The files that evaluated again since the last `take`. */
    pending: () => [...swapped],
    /** The files and closure counts of the swap that just applied; the collector starts empty again. */
    take() {
      const files = [...swapped];
      swapped.clear();
      const taken = closures;
      closures = undefined;
      return {
        files,
        closures: taken
      };
    }
  };
}
