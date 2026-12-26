import { outcomeOf } from "./apply-change.ts";
import type { ChangeOptions, ChangeOutcome } from "./apply-change.ts";
import { heldLine } from "#src/vite/dev/live/dependencies/swap-policy.js";
import type { UncompiledModule } from "#src/vite/dev/live/revalidate.js";
import { staleModules } from "#src/vite/dev/live/revalidate.js";
import type { SwapRunner } from "#src/vite/dev/swap/hmr-hooks.js";
import type { SwapLog } from "#src/vite/dev/swap/swap-log.js";
import { duplicateModules, isRuntimeFile } from "#src/vite/dev/swap/recovery.js";
import { SwapResultKind } from "#src/vite/dev/swap/state/swap-result.js";

const UNKNOWN_VERSION = "of an unknown version";

// A module the server cannot compile makes the whole rebuild wait: the others would swap onto code that depends on it
function refusal({ uncompiled, count, log }: {
  readonly uncompiled: UncompiledModule;
  readonly count: number;
  readonly log: SwapLog;
}) {
  const others = count > 1 ? ` (and ${count - 1} more)` : "";
  const error = new Error(`${uncompiled.file} cannot be compiled${others}: ${uncompiled.error.message}`);
  log(`the rebuild was not applied, so every module goes on with the code it had: ${error.message}`);
  return {
    result: {
      kind: SwapResultKind.FAILED,
      reason: error.message
    },
    undoneBy: error
  } satisfies ChangeOutcome;
}

/**
 * Has a thread take what the server now answers differently, after a rebuild
 * of the package or a restart of the server, as one change
 * (`apply-change.ts`). A window and a dev worker take it the same way, so no
 * thread runs again a module that did not change.
 *
 * @returns How it ended, or null when nothing differs.
 */
export async function takeChanges({ swap, log, onKept, isDeferred = false, saidHeld = new Set() }: {
  readonly swap: SwapRunner;
  readonly log: SwapLog;
  readonly onKept: ChangeOptions["onKept"];
  /** Leaves what applied undoable (`ChangeOutcome.settle`), for a change that every thread keeps or none does. */
  readonly isDeferred?: boolean;
  /** The held packages the server has already told of. */
  readonly saidHeld?: ReadonlySet<string>;
}) {
  const changes = await staleModules(swap.runner);
  for (const [name, installed] of changes.held) {
    const running = swap.heldVersion(name) ?? UNKNOWN_VERSION;
    // The same version with other edits (a build compares with a dev run's patched one) is no news, and the server says what it knows of itself
    const isNews = running !== installed && !saidHeld.has(name);
    if (isNews) {
      swap.logOnce(
        heldLine({
          name,
          running,
          installed: installed ?? UNKNOWN_VERSION
        })
      );
    }
  }

  const [uncompiled] = changes.uncompiled;
  if (uncompiled !== undefined) {
    return refusal({
      uncompiled,
      count: changes.uncompiled.length,
      log
    });
  }

  const isUnchanged = changes.urls.length === 0 && changes.externals.size === 0;
  if (isUnchanged) {
    return null;
  }

  // A changed hot swap runtime runs every module: the graph is made again on it, with everything else that changed
  const isRuntimeChanged = changes.urls.some(url => isRuntimeFile(swap.runner.evaluatedModules.getModuleByUrl(url)?.file ?? url));
  const isRebuilt = isRuntimeChanged && await swap.recover("the package's hot swap runtime changed");
  if (isRebuilt) {
    return outcomeOf(SwapResultKind.RESET);
  }

  const outcome: ChangeOutcome = await swap.applyChange({
    changes,
    onKept,
    isDeferred
  });
  if (outcome.undoneBy !== undefined) {
    log(`the change was taken back, so its ${changes.urls.length + changes.externals.size} module(s) go on with the code they had`);
    return outcome;
  }

  // A file loaded as two modules rebuilds the graph so that every module runs on one consistent build.
  const copies = duplicateModules(swap.runner);
  if (copies.length > 0) {
    await swap.recover(`a file is loaded as two modules (${copies.join(", ")})`);
  }

  return outcome;
}
