import { guardFailedSwaps } from "#src/vite/dev/failed-swap-guard.js";
import type { SwapLog } from "#src/vite/dev/swap/swap-log.js";
import type { SwapResult } from "#src/vite/dev/swap/state/swap-result.js";
import { remakeDerived, settleReads } from "#src/vite/hot-swap/derived-reads.js";
import { devRegistry } from "#src/dev/runtime/dev-registry.js";
import { noteUnswappable } from "#src/dev/runtime/swap-report.js";
import { errorOf } from "#src/vite/compile/diagnostics.js";
import type { UpdatePayload } from "vite";
import type { HMRLogger, ModuleRunner } from "vite/module-runner";

const BEFORE_UPDATE_EVENT = "vite:beforeUpdate";
const AFTER_UPDATE_EVENT = "vite:afterUpdate";

type HmrClient = NonNullable<ModuleRunner["hmrClient"]>;

/** Vite's HMR logger over `log`; an error the collector already reported is left out. */
export function swapLogger({ log, reported }: {
  readonly log: SwapLog;
  readonly reported: WeakSet<Error>;
}) {
  const logger: HMRLogger = {
    debug: log,
    error(message) {
      const isReported = message instanceof Error && reported.has(message);
      if (!isReported) {
        log(message);
      }
    }
  };
  return logger;
}

// Makes again the values made from what the update changed, and has the swap report name them
function takeDerived({ hmrClient, log }: {
  readonly hmrClient: HmrClient;
  readonly log: SwapLog;
}) {
  for (const { subject, isRemade, error } of remakeDerived(hmrClient.dataMap)) {
    if (isRemade) {
      devRegistry().keptOutcomes.push({
        name: subject,
        isRecreated: true
      });
      continue;
    }

    const failure = error === undefined ? undefined : errorOf(error);
    if (failure !== undefined) {
      log(`${subject} could not be made again from an import that changed, so it stays as it was:`, failure);
    }

    noteUnswappable({
      subject,
      reason: failure?.message ?? "made from an import that changed, which takes an edit of its own module"
    });
  }
}

/** Has Vite's HMR client end each swap in a result, and tell `onApplied` of each applied update. */
export function hookSwaps({ hmrClient, log, reported, onResult, onApplied }: {
  readonly hmrClient: HmrClient;
  readonly log: SwapLog;
  readonly reported: WeakSet<Error>;
  readonly onResult: (result: SwapResult) => void;
  readonly onApplied: () => void;
}) {
  Object.assign(hmrClient, {
    warnFailedUpdate(error: Error, failedPath: string | string[]) {
      if (!reported.has(error)) {
        log(`${String(failedPath)} could not be swapped:`, error);
      }
    }
  });
  guardFailedSwaps({
    hmrClient,
    onResult
  });
  // The tag a runner's own listener carries (`runnerListener`) is copied, so a takeover still drops it
  const listeners = [
    [BEFORE_UPDATE_EVENT, () => settleReads(hmrClient.dataMap)],
    [AFTER_UPDATE_EVENT, () => {
      takeDerived({
        hmrClient,
        log
      });
      onApplied();
    }]
  ] as const;
  for (const [event, listener] of listeners) {
    hmrClient.customListenersMap.set(event, [
      ...hmrClient.customListenersMap.get(event) ?? [],
      Object.assign(listener, onApplied)
    ]);
  }
}

/**
 * Applies an update as Vite's own handler does, and resolves once every accept
 * callback ran: the handler itself queues the update and answers at once.
 */
export async function applyUpdate({ hmrClient, payload }: {
  readonly hmrClient: HmrClient | undefined;
  readonly payload: UpdatePayload;
}) {
  if (hmrClient === undefined) {
    return;
  }

  await hmrClient.notifyListeners(BEFORE_UPDATE_EVENT, payload);
  await Promise.all(payload.updates.map(update => hmrClient.queueUpdate(update)));
  await hmrClient.notifyListeners(AFTER_UPDATE_EVENT, payload);
}
