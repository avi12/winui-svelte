import { DONE } from "./iterator-record.ts";

/** What an iterator helper does: one step, and what closing it closes. */
export interface HelperSteps {
  /** The next value, or `DONE`. */
  readonly step: () => unknown;
  /** Closes what is open, called at most once and never after the last step. */
  readonly close: () => void;
}

function isSame(value: unknown) {
  return value;
}

/**
 * An iterator helper object. The specification's own prototype refuses an
 * object the engine did not make, so the steps run under a `map` of the
 * engine that changes no value: the object, its `next` and `return` and its
 * `Symbol.toStringTag` are then the engine's.
 */
export function iteratorHelper({ step, close }: HelperSteps) {
  let isRunning = false;
  function guarded<TResult>(run: () => TResult) {
    if (isRunning) {
      throw new TypeError("the iterator helper is already running");
    }

    isRunning = true;
    try {
      return run();
    } finally {
      isRunning = false;
    }
  }

  return Iterator.from<unknown>({
    next() {
      const value = guarded(step);
      return value === DONE ? {
        value: undefined,
        done: true
      } : {
        value,
        done: false
      };
    },
    return() {
      guarded(close);
      return {
        value: undefined,
        done: true
      };
    }
  }).map(isSame);
}
