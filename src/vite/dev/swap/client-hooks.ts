import { guardFailedSwaps } from "#src/vite/dev/failed-swap-guard.js";
import type { SwapLog } from "#src/vite/dev/swap/hmr-hooks.js";
import type { SwapResult } from "#src/vite/dev/swap/state/swap-result.js";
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
  hmrClient.customListenersMap.set(AFTER_UPDATE_EVENT, [
    ...hmrClient.customListenersMap.get(AFTER_UPDATE_EVENT) ?? [],
    onApplied
  ]);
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
