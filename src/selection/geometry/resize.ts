import type { Rectangle, Size } from "#src/capture/region.js";
import { DEFAULT_MINIMUM_SIZE, distanceBetween, rectangleBottom, rectangleCorners, rectangleFromPoints, rectangleRight } from "#src/selection/geometry/rectangles.js";
import type { Point } from "#src/selection/geometry/rectangles.js";

/** A corner or an edge being dragged: the opposite corner or edge stays put as the anchor. */
export interface CornerGrip {
  readonly anchor: Point;

  /** Plus or minus one per axis, away from the anchor; 0 on the axis an edge leaves alone. */
  readonly direction: Point;

  /** The length the selection keeps along an axis whose direction is 0; left out for a corner. */
  readonly held?: Point;
}

/** The distance a press may be from a corner and still take hold of it. */
export const DEFAULT_CORNER_REACH = 28;

/**
 * The corner of a selection within reach of a point.
 *
 * @param options - The selection, the point and how far a press reaches.
 * @returns The nearest corner, or undefined when none is within `reach`.
 */
export function nearestCorner({ selection, point, reach = DEFAULT_CORNER_REACH }: {
  selection: Rectangle;
  point: Point;
  reach?: number;
}) {
  let nearest: Point | undefined = undefined;
  let nearestDistance = Infinity;
  for (const corner of rectangleCorners(selection)) {
    const distance = distanceBetween({
      first: corner,
      second: point
    });
    const isNearer = distance < nearestDistance;
    if (isNearer) {
      nearest = corner;
      nearestDistance = distance;
    }
  }

  const isInReach = nearestDistance <= reach;
  if (!isInReach) {
    return undefined;
  }

  return nearest;
}

/**
 * Whether a corner resizes along the falling diagonal (top left and bottom
 * right) rather than the rising one, for the cursor to match.
 *
 * @param options - The selection and one of its corners.
 * @returns True for top left and bottom right.
 */
export function isFallingCorner({ selection, corner }: {
  selection: Rectangle;
  corner: Point;
}) {
  const isLeft = corner.x === selection.x;
  const isTop = corner.y === selection.y;
  return isLeft === isTop;
}

/**
 * Takes hold of a corner: the opposite corner becomes the anchor.
 *
 * @param options - The selection and the corner `nearestCorner` found.
 * @returns The grip `resizeRegion` follows.
 */
export function gripCorner({ selection, corner }: {
  selection: Rectangle;
  corner: Point;
}) {
  const anchor = {
    x: selection.x + rectangleRight(selection) - corner.x,
    y: selection.y + rectangleBottom(selection) - corner.y
  };
  return {
    anchor,
    direction: {
      x: Math.sign(corner.x - anchor.x),
      y: Math.sign(corner.y - anchor.y)
    }
  } satisfies CornerGrip;
}

function reachAlong({ anchor, pointer, direction, limit, minimumSize }: {
  anchor: number;
  pointer: number;
  direction: number;
  limit: number;
  minimumSize: number;
}) {
  const extent = Math.max(minimumSize, (pointer - anchor) * direction);
  return Math.min(Math.max(anchor + extent * direction, 0), limit);
}

function reachOrHold({ direction, held, ...reach }: {
  anchor: number;
  pointer: number;
  direction: number;
  held: number;
  limit: number;
  minimumSize: number;
}) {
  const isHeld = direction === 0;
  if (isHeld) {
    return reach.anchor + held;
  }

  return reachAlong({
    ...reach,
    direction
  });
}

/**
 * The selection with the grabbed corner or edge at the pointer, never smaller than
 * `minimumSize` and never past the edge of `bounds`.
 *
 * @param options - The grip, the pointer, the area and the smallest side.
 * @returns The resized selection.
 */
export function resizeRegion({ grip, pointer, bounds, minimumSize = DEFAULT_MINIMUM_SIZE }: {
  grip: CornerGrip;
  pointer: Point;
  bounds: Size;
  minimumSize?: number;
}) {
  const held = grip.held ?? {
    x: 0,
    y: 0
  };
  const left = reachOrHold({
    anchor: grip.anchor.x,
    pointer: pointer.x,
    direction: grip.direction.x,
    held: held.x,
    limit: bounds.width,
    minimumSize
  });
  const top = reachOrHold({
    anchor: grip.anchor.y,
    pointer: pointer.y,
    direction: grip.direction.y,
    held: held.y,
    limit: bounds.height,
    minimumSize
  });
  return rectangleFromPoints({
    first: grip.anchor,
    second: {
      x: left,
      y: top
    }
  });
}
