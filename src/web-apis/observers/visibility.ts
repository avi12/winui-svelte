import { intersect } from "./geometry.ts";
import type { ObservedBox } from "./geometry.ts";

// Whether nothing covers or distorts a box, over what the platform can tell of
// its tree and of the windows above. Every answer that is not certain is "no".

// Rounding in a transform's matrix, and the most windows a walk up the stack visits.
const TOLERANCE = 0.001;
const MOST_WINDOWS = 4096;
const NO_WINDOW = 0n;

/** A point in device-independent pixels. */
export interface ObservedPoint {
  readonly x: number;
  readonly y: number;
}

/** What the tree walk needs to know of the elements. */
export interface VisualFacts<T> {
  parent(node: T): T | null;
  children(node: T): readonly T[];
  /** The same for every wrapper of one element. */
  key(node: T): unknown;
  /** Whether it paints at all: visible, with some opacity. */
  isDrawn(node: T): boolean;
  /** Whether it paints as laid out: visible, fully opaque, no projection, 3D transform or composition visual. */
  isPlain(node: T): boolean;
  zIndex(node: T): number;
  bounds(node: T): ObservedBox;
}

/** The windows on the screen, in pixels. */
export interface WindowStack {
  /** Visible, not minimized and not cloaked. */
  isShown(window: bigint): boolean;
  /** The next window up; 0 at the top. */
  above(window: bigint): bigint;
  screenBox(window: bigint): ObservedBox | null;
  clientOrigin(window: bigint): ObservedPoint | null;
}

function overlaps({ first, second }: {
  first: ObservedBox;
  second: ObservedBox;
}) {
  const shared = intersect({
    first,
    second
  });
  return shared !== null && shared.width > 0 && shared.height > 0;
}

/** Whether a transform, given where it puts (0, 0), (1, 0) and (0, 1), only moves or scales up evenly. */
export function isUpright({ origin, right, down }: {
  origin: ObservedPoint;
  right: ObservedPoint;
  down: ObservedPoint;
}) {
  const scale = right.x - origin.x;
  const skews = [right.y - origin.y, down.x - origin.x, down.y - origin.y - scale];
  return scale >= 1 - TOLERANCE && skews.every(skew => Math.abs(skew) <= TOLERANCE);
}

// Whether a sibling painted after the node reaches into the box.
function isCoveredBySibling<T>({ facts, node, parent, box }: {
  facts: VisualFacts<T>;
  node: T;
  parent: T;
  box: ObservedBox;
}) {
  const siblings = facts.children(parent);
  const key = facts.key(node);
  const iOwn = siblings.findIndex(sibling => facts.key(sibling) === key);
  const isLost = iOwn < 0;
  if (isLost) {
    return true;
  }

  const ownZ = facts.zIndex(node);
  return siblings.some((sibling, i) => {
    if (i === iOwn) {
      return false;
    }

    const zIndex = facts.zIndex(sibling);
    const isAbove = zIndex > ownZ || (zIndex === ownZ && i > iOwn);
    return isAbove && facts.isDrawn(sibling) && overlaps({
      first: facts.bounds(sibling),
      second: box
    });
  });
}

/** Whether the element and its ancestors paint as laid out, with nothing of the tree painted over the box. */
export function isClearInTree<T>({ facts, node, box }: {
  facts: VisualFacts<T>;
  node: T;
  box: ObservedBox;
}) {
  let current: T | null = node;
  while (current !== null) {
    if (!facts.isPlain(current)) {
      return false;
    }

    const parent: T | null = facts.parent(current);
    const isCovered = parent !== null && isCoveredBySibling({
      facts,
      node: current,
      parent,
      box
    });
    if (isCovered) {
      return false;
    }

    current = parent;
  }

  return true;
}

/** Whether the window shows and no window above it reaches into the box (in pixels of its client area). */
export function isClearOfWindows({ stack, window, box }: {
  stack: WindowStack;
  window: bigint;
  box: ObservedBox;
}) {
  const origin = stack.clientOrigin(window);
  const isHidden = origin === null || !stack.isShown(window);
  if (isHidden) {
    return false;
  }

  const onScreen = {
    ...box,
    x: box.x + origin.x,
    y: box.y + origin.y
  };
  let current = stack.above(window);
  for (let i = 0; i < MOST_WINDOWS; i++) {
    if (current === NO_WINDOW) {
      return true;
    }

    if (stack.isShown(current)) {
      const other = stack.screenBox(current);
      const isCovering = other === null || overlaps({
        first: other,
        second: onScreen
      });
      if (isCovering) {
        return false;
      }
    }

    current = stack.above(current);
  }

  return false;
}
