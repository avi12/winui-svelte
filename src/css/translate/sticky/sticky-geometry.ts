// The arithmetic of `position: sticky`, apart from WinUI so it runs under
// `node --test`: how far an element may be moved along one axis, and the
// expression that moves it as the scroll viewer scrolls.

import { ScrollAxis } from "#src/css/parse/conditions/scroll-timeline.js";

/** The names the sticky expression reads its numbers by. */
export const StickyParameter = {
  SCROLLER: "scroller",
  PIN: "pin"
} as const;

/** The scalars of a pin's property set: where each edge starts to hold and how far it may carry. */
export const StickyProperty = {
  NEAR_FROM: "NearFrom",
  NEAR_MAX: "NearMax",
  FAR_FROM: "FarFrom",
  FAR_MAX: "FarMax"
} as const;

/** A scalar of a pin's property set. */
export type StickyProperty = typeof StickyProperty[keyof typeof StickyProperty];

/** One axis of a sticky element, in px of the scrolled content. */
export interface StickyAxisGeometry {
  readonly start: number;
  readonly size: number;
  readonly containerStart: number;
  readonly containerSize: number;
  readonly viewport: number;
  /** The `top` or `left` inset; null for `auto`. */
  readonly near: number | null;
  /** The `bottom` or `right` inset; null for `auto`. */
  readonly far: number | null;
}

/**
 * The scalars for one axis: the element is carried no farther than its
 * containing block's edge, and an element too large for both insets keeps the
 * near one, as in CSS.
 */
export function stickyRange({ start, size, containerStart, containerSize, viewport, near, far }: StickyAxisGeometry) {
  const hasNear = near !== null;
  const hasFar = far !== null;
  const farInset = hasNear && hasFar ? Math.min(far, viewport - near - size) : far ?? 0;
  return {
    [StickyProperty.NEAR_FROM]: hasNear ? near - start : 0,
    [StickyProperty.NEAR_MAX]: hasNear ? Math.max(0, containerStart + containerSize - start - size) : 0,
    [StickyProperty.FAR_FROM]: hasFar ? start + size + farInset - viewport : 0,
    [StickyProperty.FAR_MAX]: hasFar ? Math.max(0, start - containerStart) : 0
  };
}

/** The translation along an axis; the manipulation translation is the negated scroll offset. */
export function stickyExpression(axis: ScrollAxis) {
  const component = axis === ScrollAxis.HORIZONTAL ? "X" : "Y";
  const translation = `${StickyParameter.SCROLLER}.Translation.${component}`;
  function read(property: string) {
    return `${StickyParameter.PIN}.${property}`;
  }

  const near = `Clamp(${read(StickyProperty.NEAR_FROM)} - ${translation}, 0, ${read(StickyProperty.NEAR_MAX)})`;
  const far = `Clamp(${translation} + ${read(StickyProperty.FAR_FROM)}, 0, ${read(StickyProperty.FAR_MAX)})`;
  return `${near} - ${far}`;
}

/**
 * Whether the pin holds the element at its near edge (top or left) and at its
 * far edge (bottom or right) at this scroll offset: the expression moves it
 * there by more than nothing, as CSS calls an element stuck.
 */
export function stuckSides({ range, offset }: {
  range: Readonly<Record<StickyProperty, number>>;
  offset: number;
}) {
  const near = Math.min(Math.max(range[StickyProperty.NEAR_FROM] + offset, 0), range[StickyProperty.NEAR_MAX]);
  const far = Math.min(Math.max(range[StickyProperty.FAR_FROM] - offset, 0), range[StickyProperty.FAR_MAX]);
  return {
    isNear: near > 0,
    isFar: far > 0
  };
}
