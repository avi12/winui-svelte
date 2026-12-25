import { outcomeOf } from "./apply-change.ts";
import type { ChangeOptions, ChangeOutcome } from "./apply-change.ts";
import { staleModules } from "#src/vite/dev/live/revalidate.js";
import type { SwapLog, SwapRunner } from "#src/vite/dev/swap/hmr-hooks.js";
import { duplicateModules, isRuntimeFile } from "#src/vite/dev/swap/recovery.js";
import { SwapResultKind } from "#src/vite/dev/swap/state/swap-result.js";

const UNKNOWN_VERSION = "of an unknown version";

function heldLine({ name, running, installed }: {
  readonly name: string;
  readonly running: string;
  readonly installed: string;
}) {
  return `${name} ${running} goes on running, though ${name} ${installed} is served now: it cannot change in a running thread, so it waits for the app's next start`;
}

/**
 * Has a thread take what the server now answers differently, after a rebuild
 * of the package or a restart of the server, as one change
 * (`apply-change.ts`). A window and a dev worker take it the same way, so no
 * thread runs again a module that did not change.
 *
 * @returns How it ended, or null when nothing differs.
 */
export async function takeChanges({ swap, log, onKept }: {
  readonly swap: SwapRunner;
  readonly log: SwapLog;
  readonly onKept: ChangeOptions["onKept"];
}) {
  const changes = await staleModules(swap.runner);
  for (const [name, installed] of changes.held) {
    swap.logOnce(
           heldLine({
      name,
      running: swap.heldVersion(name) ?? UNKNOWN_VERSION,
      installed: installed ?? UNKNOWN_VERSION
    })
         );
  }

  if (changes.urls.length === 0) {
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
    onKept
  });
  if (outcome.undoneBy !== undefined) {
    log(`the change was taken back, so its ${changes.urls.length} module(s) go on with the code they had`);
    return outcome;
  }

  // A file loaded as two modules rebuilds the graph so that every module runs on one consistent build.
  const copies = duplicateModules(swap.runner);
  if (copies.length > 0) {
    await swap.recover(`a file is loaded as two modules (${copies.join(", ")})`);
  }

  return outcome;
}
