import { guardFailedSwaps } from "#src/vite/dev/failed-swap-guard.js";
import type { SwapLog } from "#src/vite/dev/swap/swap-log.js";
import type { SwapResult } from "#src/vite/dev/swap/state/swap-result.js";
import { DERIVED_ROUNDS, staleModules } from "#src/vite/hot-swap/derived-reads.js";
import type { Update, UpdatePayload } from "vite";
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

// Evaluates again each module made from an import that swapped (a validator built from a schema), which
// importing it did not do; what that makes another value is taken in turn
async function evaluateDerived(hmrClient: HmrClient) {
  
  for (let round = 0; round < DERIVED_ROUNDS; round++) {
    const stale = staleModules(new Set(hmrClient.dataMap.values()));
    const paths = [...hmrClient.dataMap].filter(([, data]) => stale.has(data)).map(([path]) => path);
    if (paths.length === 0) {
      return;
    }

    const updates = paths.map(path => ({
      type: "js-update",
      path,
      acceptedPath: path,
      timestamp: Date.now()
    } satisfies Update));
    await Promise.all(updates.map(update => hmrClient.queueUpdate(update)));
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
  const applied = Object.assign(async () => {
    await evaluateDerived(hmrClient);
    onApplied();
  }, onApplied);
  hmrClient.customListenersMap.set(AFTER_UPDATE_EVENT, [
    ...hmrClient.customListenersMap.get(AFTER_UPDATE_EVENT) ?? [],
    applied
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
