import type { HotPayload, Update } from "vite";

/**
 * The updates that failed, to apply again after the next one that applies.
 * One save of several files arrives as several updates when an agent writes
 * them one at a time: a component that renders a function its module does
 * not export yet, or reads a prop its parent does not pass yet, fails and is
 * left broken, though the update that follows makes it whole. As Vite's
 * client does with a failed module, each such update is sent again after the
 * next update applies; one that still fails waits for the next.
 */
export function createFailedUpdates() {
  const failed = new Map<string, Update>();
  const retries = new WeakSet<HotPayload>();
  return {
    /**
     * Records a component that threw once it had swapped: Svelte renders a
     * swapped component in an effect, after its update applied, so what it
     * throws reaches no update. `url` is the module's, as the runner knows it.
     */
    noteBroken(url: string) {
      failed.set(url, {
        type: "js-update",
        path: url,
        acceptedPath: url,
        timestamp: Date.now()
      });
    },
    /** Records the module updates of a payload that failed. */
    note(payload: HotPayload) {
      if (payload.type !== "update") {
        return;
      }

      for (const update of payload.updates) {
        failed.set(update.path, update);
      }
    },
    /**
     * The payload that applies the failed updates again, after `payload`
     * applied; null when none failed, or when `payload` was itself a retry.
     */
    retryAfter(payload: HotPayload) {
      const isRetry = retries.has(payload);
      const isApplying = payload.type === "update" && !isRetry;
      if (payload.type === "update") {
        for (const update of payload.updates) {
          failed.delete(update.path);
        }
      }

      const isWaiting = isApplying && failed.size > 0;
      if (!isWaiting) {
        return null;
      }

      const timestamp = Date.now();
      const retry: HotPayload = {
        type: "update",
        updates: [...failed.values()].map(update => ({
          ...update,
          timestamp
        }))
      };
      failed.clear();
      retries.add(retry);
      return retry;
    }
  };
}
