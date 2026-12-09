import type { BoundedCache } from "#src/win2d/context-2d/content/bounded-cache.js";
import { conicPixels } from "./conic-pixels.ts";
import type { ConicStop } from "./conic-pixels.ts";
import { applyToPoint, invert, isInvertible } from "#src/win2d/context-2d/geometry/transform-math.js";
import { multiply, rotation, scaling, translation } from "#src/win2d/geometry/matrix.js";
import { bufferOf } from "#src/winrt/winrt-buffers.js";
import { CanvasImageBrush } from "#winui/microsoft/graphics/canvas/brushes/CanvasImageBrush";
import { CanvasAlphaMode } from "#winui/microsoft/graphics/canvas/CanvasAlphaMode";
import { CanvasBitmap } from "#winui/microsoft/graphics/canvas/CanvasBitmap";
import type { Color, Matrix3x2 } from "#winui/microsoft/graphics/canvas/CanvasDrawingSession";
import type { ICanvasResourceCreator } from "#winui/microsoft/graphics/canvas/ICanvasResourceCreator";
import { DirectXPixelFormat } from "#winui/microsoft/graphics/direct-x/DirectXPixelFormat";

// Win2D has no conic brush, so one is drawn into a square bitmap around its
// center and painted through an image brush. The colors depend only on the
// angle, so the bitmap is made once per set of stops and size: the brush's
// transform scales it to reach what is painted, turns it and moves it.

const SMALLEST_SIZE = 256;
const LARGEST_SIZE = 2048;
const BYTES_PER_PIXEL = 4;
// Beyond the farthest corner, so that filtering never reaches the bitmap's edge.
const MARGIN = 2;
const BITMAP_DPI = 96;

/** The bytes of conic bitmaps a canvas keeps: two of the largest, or many smaller ones. */
export const CONIC_CACHE_BYTES = 2 * LARGEST_SIZE * LARGEST_SIZE * BYTES_PER_PIXEL;

/** What a conic brush depends on besides its gradient: where it is painted, and where bitmaps are kept. */
export interface ConicTarget {
  cache: BoundedCache<CanvasBitmap>;
  matrix: Matrix3x2;
  width: number;
  height: number;
}

// The side of the bitmap for a diameter in canvas pixels: a power of two within the bounds.
function conicSizeFor(diameter: number) {
  const power = 2 ** Math.ceil(Math.log2(Math.max(1, diameter)));
  return Math.min(LARGEST_SIZE, Math.max(SMALLEST_SIZE, power));
}

// How far, in the gradient's own units, the canvas reaches from the center.
function reachOf({ target, centerX, centerY }: {
  target: ConicTarget;
  centerX: number;
  centerY: number;
}) {
  const inverse = invert(target.matrix);
  const corners = [[0, 0], [target.width, 0], [0, target.height], [target.width, target.height]];
  const distances = corners.map(([x = 0, y = 0]) => {
    const point = applyToPoint({
      matrix: inverse,
      x,
      y
    });
    return Math.hypot(point.x - centerX, point.y - centerY);
  });
  return Math.max(...distances) + MARGIN;
}

/**
 * An image brush that paints a conic gradient over the whole canvas, or
 * undefined when the transform flattens it to nothing.
 */
export function conicBrush({ creator, target, stops, startAngle, centerX, centerY }: {
  creator: ICanvasResourceCreator;
  target: ConicTarget;
  stops: readonly (ConicStop & {
    color: Color;
  })[];
  startAngle: number;
  centerX: number;
  centerY: number;
}) {
  const { matrix, cache } = target;
  const isFlat = !isInvertible(matrix);
  if (isFlat) {
    return undefined;
  }

  const reach = reachOf({
    target,
    centerX,
    centerY
  });
  const magnification = Math.max(Math.hypot(matrix.m11, matrix.m12), Math.hypot(matrix.m21, matrix.m22));
  const size = conicSizeFor(2 * reach * magnification);
  const bitmap = cache.get({
    key: `${size} ${stops.map(({ position, color }) => `${position}:${color.a},${color.r},${color.g},${color.b}`).join(" ")}`,
    bytes: size * size * BYTES_PER_PIXEL,
    create() {
      const square = {
        width: size,
        height: size
      };
      const pixels = conicPixels({
        stops,
        ...square,
        box: square,
        center: {
          x: size / 2,
          y: size / 2
        },
        from: 0,
        isRepeating: false
      });
      // The generated createFromBytes sends any object, a Uint8Array included, down its IBuffer path.
      return CanvasBitmap.createFromBytes(
        creator,
        bufferOf(pixels),
        size,
        size,
        DirectXPixelFormat.B8G8R8A8UIntNormalized,
        BITMAP_DPI,
        CanvasAlphaMode.Premultiplied
      );
    }
  });
  const brush = new CanvasImageBrush(creator, bitmap);
  const centered = translation({
    x: -size / 2,
    y: -size / 2
  });
  const scaled = multiply({
    first: centered,
    second: scaling({
      x: 2 * reach / size,
      y: 2 * reach / size
    })
  });
  const turned = multiply({
    first: scaled,
    second: rotation({ radians: startAngle })
  });
  brush.transform = multiply({
    first: turned,
    second: translation({
      x: centerX,
      y: centerY
    })
  });
  return brush;
}
