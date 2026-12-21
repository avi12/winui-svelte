import type { Window } from "#src/winui.js";

// Shared through the realm, not a module: a module graph rebuilt in dev loads
// this file again, and the hold must outlive the copy that took it.
const HOLD_KEY = Symbol.for("winui-svelte.orphan-hold");

interface OrphanHold {
  count: number;
  readonly waiting: (() => void)[];
  // The windows of unmounted Window components, oldest first; a hot swap of the
  // window host loads it again, and the new copy adopts what the old one left
  readonly orphans: Window[];
}

// globalThis, with the hold it may carry (its own `globalThis` makes it a match)
interface HoldScope {
  readonly globalThis: unknown;
  [HOLD_KEY]?: OrphanHold;
}

function holdOf() {
  const scope: HoldScope = globalThis;
  scope[HOLD_KEY] ??= {
    count: 0,
    waiting: [],
    orphans: []
  };
  return scope[HOLD_KEY];
}

/**
 * Keeps the windows of unmounted Window components open while a module graph
 * is rebuilt, so the remount adopts them instead of their closing (and an
 * `onclosed` ending the app); returns what releases the hold.
 */
export function holdOrphans() {
  const hold = holdOf();
  hold.count += 1;
  let isReleased = false;
  return () => {
    if (isReleased) {
      return;
    }

    isReleased = true;
    hold.count -= 1;
    const isFree = hold.count === 0;
    if (isFree) {
      for (const run of hold.waiting.splice(0)) {
        run();
      }
    }
  };
}

/** Runs `run` now, or once no rebuild holds orphaned windows. */
export function whenOrphansFree(run: () => void) {
  const hold = holdOf();
  const isFree = hold.count === 0;
  if (isFree) {
    run();
    return;
  }

  hold.waiting.push(run);
}

/** Leaves a window for the next Window component that mounts to adopt. */
export function leaveOrphan(window: Window) {
  holdOf().orphans.push(window);
}

/** The oldest window left by an unmounted Window component, taken; undefined when there is none. */
export function adoptOrphan() {
  return holdOf().orphans.shift();
}

/** Takes a window back from the orphans; whether it was still one (no remount adopted it). */
export function reclaimOrphan(window: Window) {
  const { orphans } = holdOf();
  const index = orphans.indexOf(window);
  const isOrphan = index !== -1;
  if (isOrphan) {
    orphans.splice(index, 1);
  }

  return isOrphan;
}
