import type { Rectangle, Size } from "#src/capture/region.js";
import { overlapOf, wholeOf } from "#src/capture/region.js";
import { boundsOf, DEFAULT_MINIMUM_SIZE, inflateRectangle, rectangleBottom, rectangleFromPoints, rectangleRight } from "#src/selection/geometry/rectangles.js";
import type { Point } from "#src/selection/geometry/rectangles.js";

export { boundsOf, DEFAULT_MINIMUM_SIZE, distanceBetween, inflateRectangle, rectangleContains, rectangleFromPoints } from "#src/selection/geometry/rectangles.js";
export type { Point } from "#src/selection/geometry/rectangles.js";
export { DEFAULT_CORNER_REACH, gripCorner, isFallingCorner, nearestCorner, resizeRegion } from "#src/selection/geometry/resize.js";
export type { CornerGrip } from "#src/selection/geometry/resize.js";

/** A lasso loop narrower or shorter than this was a click or a slip. */
export const DEFAULT_MINIMUM_STROKE = 10;

/** How far a finished lasso loop's box grows, so the loop's own line does not clip what it circled. */
export const DEFAULT_LASSO_PADDING = 16;

/** What `lassoRegion` is given. */
export interface LassoRegionOptions {
  /** The points of the loop, in the order they were drawn. */
  readonly loop: Iterable<Point>;

  /** The area a selection may lie in, from its own top left. */
  readonly bounds: Size;

  /** A loop narrower or shorter than this is no circle; 10 by default. */
  readonly minimumStroke?: number;

  /** How far the loop's box grows; 16 by default. */
  readonly padding?: number;
}

/**
 * The rectangle a finished lasso loop selects: its bounding box, grown by
 * `padding` and kept inside `bounds`.
 *
 * @param options - The loop, the area and the limits.
 * @returns The selection, or undefined when the loop was too small.
 */
export function lassoRegion(
  { loop, bounds, minimumStroke = DEFAULT_MINIMUM_STROKE, padding = DEFAULT_LASSO_PADDING }: LassoRegionOptions
) {
  const drawn = boundsOf(loop);
  const isEmpty = drawn === undefined;
  if (isEmpty) {
    return undefined;
  }

  const isTooSmall = drawn.width < minimumStroke || drawn.height < minimumStroke;
  if (isTooSmall) {
    return undefined;
  }

  return overlapOf({
    first: inflateRectangle({
      rectangle: drawn,
      amount: padding
    }),
    second: wholeOf(bounds)
  });
}

/**
 * The rectangle a dragged rectangle selects, kept inside `bounds`.
 *
 * @param options - The two corners of the drag, the area, and the smallest side.
 * @returns The selection, or undefined when it is smaller than `minimumSize` on either side.
 */
export function dragRegion({ first, second, bounds, minimumSize = DEFAULT_MINIMUM_SIZE }: {
  first: Point;
  second: Point;
  bounds: Size;
  minimumSize?: number;
}) {
  const clipped = overlapOf({
    first: rectangleFromPoints({
      first,
      second
    }),
    second: wholeOf(bounds)
  });
  const isTooSmall = clipped === undefined || clipped.width < minimumSize || clipped.height < minimumSize;
  if (isTooSmall) {
    return undefined;
  }

  return clipped;
}

/**
 * The selection dragged so `grip` (where inside it the drag took hold) sits
 * under the pointer, its size unchanged and never past the edge of `bounds`.
 *
 * @param options - The selection, the grip offset, the pointer and the area.
 * @returns The moved selection.
 */
export function moveRegion({ selection, grip, pointer, bounds }: {
  selection: Rectangle;
  grip: Point;
  pointer: Point;
  bounds: Size;
}) {
  const farthestX = Math.max(0, bounds.width - selection.width);
  const farthestY = Math.max(0, bounds.height - selection.height);
  return {
    x: Math.min(Math.max(pointer.x - grip.x, 0), farthestX),
    y: Math.min(Math.max(pointer.y - grip.y, 0), farthestY),
    width: selection.width,
    height: selection.height
  } satisfies Rectangle;
}

/**
 * A selection in the pixels of a picture of the same area. A window spans a
 * monitor in device-independent pixels and its capture in physical ones, so
 * the ratio is the monitor's scale; rounding goes outward so no edge is lost.
 *
 * @param options - The selection, the size it was drawn in, and the picture's size.
 * @returns The selection in the picture's pixels, kept inside it, or undefined when it misses it.
 */
export function pixelRegion({ selection, drawnIn, picture }: {
  selection: Rectangle;
  drawnIn: Size;
  picture: Size;
}) {
  const scaleX = picture.width / drawnIn.width;
  const scaleY = picture.height / drawnIn.height;
  const left = Math.floor(selection.x * scaleX);
  const top = Math.floor(selection.y * scaleY);
  const right = Math.ceil(rectangleRight(selection) * scaleX);
  const bottom = Math.ceil(rectangleBottom(selection) * scaleY);
  return overlapOf({
    first: {
      x: left,
      y: top,
      width: right - left,
      height: bottom - top
    },
    second: wholeOf(picture)
  });
}
