// The conditions a rule can be under: the size of the window or of a
// container, a container's scroll state or custom properties, and the queries
// the media evaluator reads. A rule under one applies while it holds, and the
// runtime restyles the element when that changes. What reads them from CSS runs
// in the build (`media-bounds.ts`, `media-container.ts`).

import type { Comparison } from "#src/css/parse/syntax/comparison.js";

/** An edge of its scroll viewer a sticky element can be held at; `none` asks that it is held at none. */
export const StuckEdge = {
  TOP: "top",
  BOTTOM: "bottom",
  LEFT: "left",
  RIGHT: "right",
  NONE: "none"
} as const;

/** An edge of its scroll viewer a sticky element can be held at. */
export type StuckEdge = typeof StuckEdge[keyof typeof StuckEdge];

/** What an `@container scroll-state(...)` asks of a scroll viewer, or of an item it snaps to. */
export const ScrollFeature = {
  /** Whether there is more to scroll to towards a side. */
  SCROLLABLE: "scrollable",
  /** The side it was last scrolled towards. */
  SCROLLED: "scrolled",
  /** The axis its scroll viewer holds it snapped on. */
  SNAPPED: "snapped"
} as const;

/** One of the features in `ScrollFeature`. */
export type ScrollFeature = typeof ScrollFeature[keyof typeof ScrollFeature];

/** The answer a scroll feature is compared with: a side, an axis for `snapped`, or none. */
export const ScrollSide = {
  ...StuckEdge,
  X: "x",
  Y: "y"
} as const;

/** One of the sides in `ScrollSide`. */
export type ScrollSide = typeof ScrollSide[keyof typeof ScrollSide];

/** A test of a custom property the container has (`style(--kind: card)`). */
export interface StyleTest {
  /** The custom property, with its dashes. */
  readonly name: string;
  readonly operator: Comparison | "set";
  /** What it is compared with, as the values are kept; empty for `set`. */
  readonly value: string;
  /** Its value where no element around the asking one sets it (`:root`, `@property`). */
  readonly fallback?: string;
}

/** The bounds, in px, of a width and height query; null where the query sets none. */
export interface MediaCondition {
  minWidth: number | null;
  maxWidth: number | null;
  minHeight: number | null;
  maxHeight: number | null;
  /**
   * Set for an `@container` query: the container's name (empty for the nearest
   * container of any name), whose size the bounds are about. Absent for `@media`.
   */
  container?: string;
  /**
   * Set for an `@container scroll-state(stuck: top)` query: the edge the
   * container (a sticky element) must be held at, or `none`. Such a query has
   * no bounds.
   */
  stuck?: StuckEdge;
  /** Set for the other `scroll-state()` queries, about the container's scrolling. */
  scroll?: {
    readonly feature: ScrollFeature;
    readonly side: ScrollSide;
  };
  /** Set for a `style()` query, about a custom property of the container. */
  style?: StyleTest;
  /**
   * The rest of a query, text the one evaluator (media/query.ts) reads:
   * `(prefers-reduced-motion: reduce)`, or `(orientation: portrait)` of a
   * container. The bounds above are the size terms of a query that has only those.
   */
  query?: string;
  /** Conditions that must hold too. */
  every?: readonly MediaCondition[];
  /** Conditions of which one must hold too. */
  some?: readonly MediaCondition[];
  /** A condition that must not hold. */
  not?: MediaCondition;
}

/** The size of the window's content, in px. */
export interface Viewport {
  width: number;
  height: number;
}

/** A condition and every condition inside it. */
export function conditionsIn(media: MediaCondition) {
  const found = [media];
  for (const { every = [], some = [], not } of found) {
    found.push(...every, ...some, ...not === undefined ? [] : [not]);
  }

  return found;
}

/** Whether a condition asks anything itself, beside what the conditions inside it do. */
export function isAsking({ minWidth, maxWidth, minHeight, maxHeight, every, some, not, ...own }: MediaCondition) {
  const isBounded = [minWidth, maxWidth, minHeight, maxHeight].some(bound => bound !== null);
  const isEmpty = every === undefined && some === undefined && not === undefined;
  return isBounded || isEmpty || own.query !== undefined || own.style !== undefined || own.stuck !== undefined || own.scroll !== undefined;
}

/** Whether the viewport is inside the bounds; a rule with a query never applies where the size is unknown. */
export function mediaMatches({ media, viewport }: {
  media: MediaCondition;
  viewport: Viewport | null;
}) {
  const isSizeUnknown = viewport === null;
  if (isSizeUnknown) {
    return false;
  }

  const { minWidth, maxWidth, minHeight, maxHeight } = media;
  const isWideEnough = minWidth === null || viewport.width >= minWidth;
  const isNarrowEnough = maxWidth === null || viewport.width <= maxWidth;
  const isTallEnough = minHeight === null || viewport.height >= minHeight;
  const isShortEnough = maxHeight === null || viewport.height <= maxHeight;
  return isWideEnough && isNarrowEnough && isTallEnough && isShortEnough;
}
