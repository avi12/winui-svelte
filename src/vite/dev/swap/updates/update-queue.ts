import { errorOf } from "#src/vite/compile/diagnostics.js";
import { createSaveTracker } from "#src/vite/dev/swap/change/save-tracker.js";
import { createFailedUpdates } from "./failed-updates.ts";
import type { HotPayload } from "vite";

/** What takes a hot payload: a module runner's own handler. */
export type UpdateHandler = (payload: HotPayload) => unknown;

/**
 * Gives a runner its hot payloads: the ones that arrive while a change or a
 * rebuild is under way wait for it, and an update that failed is sent again
 * after the next one that applies (`failed-updates.ts`).
 */
export function createUpdateQueue({ handler: currentHandler, onFailure }: {
  /** The handler of the runner that serves the thread now. */
  readonly handler: () => UpdateHandler | null;
  readonly onFailure: (error: Error) => void;
}) {
  const held: HotPayload[] = [];
  const failedUpdates = createFailedUpdates();
  const saves = createSaveTracker();

  function deliverTo({ handler, payload }: {
    handler: UpdateHandler | null;
    payload: HotPayload;
  }) {
    const endSave = payload.type === "update" ? saves.begin() : undefined;
    function failed(error: unknown) {
      endSave?.();
      failedUpdates.note(payload);
      onFailure(errorOf(error));
    }

    try {
      Promise.resolve(handler?.(payload)).then(() => {
        endSave?.();
        const retry = failedUpdates.retryAfter(payload);
        if (retry !== null) {
          deliverTo({
            handler: currentHandler(),
            payload: retry
          });
        }
      }, failed);
    } catch (error) {
      failed(error);
    }
  }

  return {
    deliverTo,
    noteBroken: failedUpdates.noteBroken,
    get isSaveInFlight() {
      return saves.isInFlight;
    },
    /** Keeps a payload until `replay`. */
    hold(payload: HotPayload) {
      held.push(payload);
    },
    /** Keeps the updates that failed before until `replay`, now that `payload` applied. */
    holdRetry(payload: HotPayload) {
      const retry = failedUpdates.retryAfter(payload);
      if (retry !== null) {
        held.push(retry);
      }
    },
    /** Gives the runner of now what was held, in order. */
    replay() {
      for (const payload of held.splice(0)) {
        deliverTo({
          handler: currentHandler(),
          payload
        });
      }
    }
  };
}
