// A timer that fires at a rate without drifting: each deadline is counted
// from the start (start + n periods), not from when the last call ran, so a
// late call does not push every later one back. `setInterval` rounds the
// period to whole milliseconds and adds each callback's lateness to the next,
// so at 120 a second (8.33 ms) it falls short of the rate. A tick that
// is more than a period late is skipped, never run back to back to catch up:
// the next one is the next deadline still ahead.

const MILLISECONDS_PER_SECOND = 1000;

/** What `startTick` is given. */
export interface TickOptions {
  /** Ticks a second; below 1 counts as 1. */
  readonly framesPerSecond: number;
  readonly onTick: () => void;

  /** Milliseconds from a steady origin; the default is `performance.now`. */
  readonly now?: () => number;
}

function periodOf(framesPerSecond: number) {
  return MILLISECONDS_PER_SECOND / Math.max(framesPerSecond, 1);
}

/**
 * Calls `onTick` at `framesPerSecond`, with each deadline counted from the
 * start. The timer does not keep the process alive.
 *
 * @param options - The rate, the callback and the clock.
 * @returns `setFramesPerSecond`, which starts counting again from now, and `stop`.
 */
export function startTick({ framesPerSecond, onTick, now = () => performance.now() }: TickOptions) {
  let period = periodOf(framesPerSecond);
  let origin = now();
  let count = 0;
  let timer: NodeJS.Timeout | undefined = undefined;

  function schedule() {
    count += 1;
    const elapsed = now() - origin;
    const isBehind = elapsed - count * period > period;
    if (isBehind) {
      count = Math.ceil(elapsed / period);
    }

    timer = setTimeout(fire, Math.max(origin + count * period - now(), 0));
    timer.unref();
  }

  function fire() {
    onTick();
    schedule();
  }

  schedule();
  return {
    setFramesPerSecond(next: number) {
      clearTimeout(timer);
      period = periodOf(next);
      origin = now();
      count = 0;
      schedule();
    },
    stop() {
      clearTimeout(timer);
      timer = undefined;
    }
  };
}
