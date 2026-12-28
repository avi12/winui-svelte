import type { Rectangle } from "#src/capture/region.js";

/** A position, in whatever unit the caller works in (device-independent pixels for pointer events). */
export interface Point {
  readonly x: number;
  readonly y: number;
}

/** The smallest side a resized or drawn selection may have. */
export const DEFAULT_MINIMUM_SIZE = 20;

/** The x of the right edge. */
export function rectangleRight(rectangle: Rectangle) {
  return rectangle.x + rectangle.width;
}

/** The y of the bottom edge. */
export function rectangleBottom(rectangle: Rectangle) {
  return rectangle.y + rectangle.height;
}

/** The four corners of a rectangle. */
export function rectangleCorners(rectangle: Rectangle) {
  const right = rectangleRight(rectangle);
  const bottom = rectangleBottom(rectangle);
  return [
    {
      x: rectangle.x,
      y: rectangle.y
    },
    {
      x: right,
      y: rectangle.y
    },
    {
      x: right,
      y: bottom
    },
    {
      x: rectangle.x,
      y: bottom
    }
  ];
}

/**
 * The distance between two points.
 *
 * @param options - The two points.
 * @returns The straight-line distance.
 */
export function distanceBetween({ first, second }: {
  first: Point;
  second: Point;
}) {
  return Math.hypot(first.x - second.x, first.y - second.y);
}

/**
 * The rectangle two opposite corners span, whichever way they were dragged.
 *
 * @param options - The two corners.
 * @returns The rectangle, with a non-negative width and height.
 */
export function rectangleFromPoints({ first, second }: {
  first: Point;
  second: Point;
}) {
  return {
    x: Math.min(first.x, second.x),
    y: Math.min(first.y, second.y),
    width: Math.abs(first.x - second.x),
    height: Math.abs(first.y - second.y)
  } satisfies Rectangle;
}

/**
 * The smallest rectangle that holds every point.
 *
 * @param points - The points, in any order.
 * @returns The bounding rectangle, or undefined for no points.
 */
export function boundsOf(points: Iterable<Point>) {
  let left = Infinity;
  let top = Infinity;
  let right = -Infinity;
  let bottom = -Infinity;
  for (const point of points) {
    left = Math.min(left, point.x);
    top = Math.min(top, point.y);
    right = Math.max(right, point.x);
    bottom = Math.max(bottom, point.y);
  }

  const isEmpty = left > right;
  if (isEmpty) {
    return undefined;
  }

  return {
    x: left,
    y: top,
    width: right - left,
    height: bottom - top
  } satisfies Rectangle;
}

/**
 * Whether a point lies in a rectangle, its edges included.
 *
 * @param options - The rectangle and the point.
 * @returns True when the point is inside or on the edge.
 */
export function rectangleContains({ rectangle, point }: {
  rectangle: Rectangle;
  point: Point;
}) {
  const isInsideX = point.x >= rectangle.x && point.x <= rectangleRight(rectangle);
  const isInsideY = point.y >= rectangle.y && point.y <= rectangleBottom(rectangle);
  return isInsideX && isInsideY;
}

/**
 * A rectangle grown by the same amount on every side.
 *
 * @param options - The rectangle and the amount; negative shrinks it.
 * @returns The grown rectangle.
 */
export function inflateRectangle({ rectangle, amount }: {
  rectangle: Rectangle;
  amount: number;
}) {
  return {
    x: rectangle.x - amount,
    y: rectangle.y - amount,
    width: rectangle.width + amount * 2,
    height: rectangle.height + amount * 2
  } satisfies Rectangle;
}
