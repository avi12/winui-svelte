// The clock the pumps poll on: plain timers, so a pump runs on any thread
// (the UI thread or a worker) without WinUI's dispatcher, and a test drives
// it by hand.

/** When a pump polls, and what time it is. */
export interface PumpTimer {
  /** Calls `run` every `milliseconds` until the result is canceled. */
  repeat(options: {
    readonly milliseconds: number;
    readonly run: () => void;
  }): { cancel(): void };

  /** Milliseconds on a monotonic clock. */
  now(): number;
}

/** The real clock: `setInterval` and `performance.now()`. */
export const SYSTEM_TIMER: PumpTimer = {
  repeat({ milliseconds, run }) {
    const interval = setInterval(run, milliseconds);
    return {
      cancel() {
        clearInterval(interval);
      }
    };
  },
  now: () => performance.now()
};

// The levels are published at most this often: about 30 times a second
const LEVEL_INTERVAL_MILLISECONDS = 33;

/**
 * Publishes the loudest peak seen since the last publish, at most about 30
 * times a second.
 *
 * @param options - `timer`: the clock; `onlevel`: the listener, if any.
 * @returns What a pump adds each peak to.
 */
export function createLevelMeter({ timer, onlevel }: {
  readonly timer: PumpTimer;
  readonly onlevel: ((peak: number) => void) | undefined;
}) {
  let loudest = 0;
  let publishedAt = -Infinity;
  return {
    add(peak: number) {
      loudest = Math.max(loudest, peak);
      const now = timer.now();
      const isDue = now - publishedAt >= LEVEL_INTERVAL_MILLISECONDS;
      if (!isDue) {
        return;
      }

      onlevel?.(loudest);
      loudest = 0;
      publishedAt = now;
    }
  };
}
