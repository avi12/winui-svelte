import type { BoundedCache } from "./bounded-cache.ts";
import { applyToPoint, invert, isInvertible } from "./transform-math.ts";
import { multiply, rotation, scaling, translation } from "#src/win2d/matrix.js";
import { CanvasImageBrush } from "#winui/microsoft/graphics/canvas/brushes/CanvasImageBrush";
import { CanvasAlphaMode } from "#winui/microsoft/graphics/canvas/CanvasAlphaMode";
import { CanvasBitmap } from "#winui/microsoft/graphics/canvas/CanvasBitmap";
import type { Color, Matrix3x2 } from "#winui/microsoft/graphics/canvas/CanvasDrawingSession";
import type { ICanvasResourceCreator } from "#winui/microsoft/graphics/canvas/ICanvasResourceCreator";
import { DirectXPixelFormat } from "#winui/microsoft/graphics/direct-x/DirectXPixelFormat";
import { IBuffer } from "#winui/windows/storage/streams/IBuffer";

// Win2D has no conic brush, so one is drawn into a square bitmap around its
// center and painted through an image brush. The colors depend only on the
// angle, so the bitmap is made once per set of stops and size: the brush's
// transform scales it to reach what is painted, turns it and moves it.

const SMALLEST_SIZE = 256;
const LARGEST_SIZE = 2048;
const BYTES_PER_PIXEL = 4;
// The colors around the circle: finer than one pixel at the edge of the largest bitmap.
const STEPS = 8192;
const MAX_CHANNEL = 255;
// From the corner of a pixel (or a step) to its middle.
const HALF = 0.5;
const FULL_TURN = 2 * Math.PI;
// Beyond the farthest corner, so that filtering never reaches the bitmap's edge.
const MARGIN = 2;
const BITMAP_DPI = 96;

/** The bytes of conic bitmaps a canvas keeps: two of the largest, or many smaller ones. */
export const CONIC_CACHE_BYTES = 2 * LARGEST_SIZE * LARGEST_SIZE * BYTES_PER_PIXEL;

interface Stop {
  position: number;
  color: Color;
}

/** What a conic brush depends on besides its gradient: where it is painted, and where bitmaps are kept. */
export interface ConicTarget {
  cache: BoundedCache<CanvasBitmap>;
  matrix: Matrix3x2;
  width: number;
  height: number;
}

// The color at a place around the circle, as premultiplied BGRA.
function bgraAt({ stops, position }: {
  stops: readonly Stop[];
  position: number;
}) {
  const iNext = stops.findIndex(stop => stop.position > position);
  const after = stops.at(iNext);
  const before = iNext === 0 ? after : stops.at(iNext === -1 ? -1 : iNext - 1);
  const isEmpty = before === undefined || after === undefined;
  if (isEmpty) {
    return [0, 0, 0, 0];
  }

  const isBetween = iNext > 0 && after.position > before.position;
  const share = isBetween ? (position - before.position) / (after.position - before.position) : 0;
  const from = before.color;
  const to = after.color;
  const alpha = from.a + (to.a - from.a) * share;
  const premultiplied = [from.b + (to.b - from.b) * share, from.g + (to.g - from.g) * share, from.r + (to.r - from.r) * share]
    .map(channel => Math.round(channel * alpha / MAX_CHANNEL));
  return [...premultiplied, Math.round(alpha)];
}

// The pixels of a conic gradient that starts along the x axis and runs
// clockwise around the middle of a square: premultiplied BGRA, row by row.
function conicPixels({ stops, size }: {
  stops: readonly Stop[];
  size: number;
}) {
  // One number per color, in the machine's byte order, so a pixel is one write.
  const colorBytes = new Uint8Array(STEPS * BYTES_PER_PIXEL);
  for (let i = 0; i < STEPS; i++) {
    const color = bgraAt({
      stops,
      position: (i + HALF) / STEPS
    });
    colorBytes.set(color, i * BYTES_PER_PIXEL);
  }

  const colors = new Uint32Array(colorBytes.buffer);
  const pixels = new Uint32Array(size * size);
  const middle = size / 2;
  for (let row = 0; row < size; row++) {
    const y = row + HALF - middle;
    for (let column = 0; column < size; column++) {
      const turns = Math.atan2(y, column + HALF - middle) / FULL_TURN;
      const step = Math.floor((turns < 0 ? turns + 1 : turns) * STEPS);
      pixels[row * size + column] = colors[Math.min(step, STEPS - 1)] ?? 0;
    }
  }

  return new Uint8Array(pixels.buffer);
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
  stops: readonly Stop[];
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
      const pixels = conicPixels({
        stops,
        size
      });
      // The generated createFromBytes sends a Uint8Array down its IBuffer path,
      // and only IBuffer.fromBuffer copies this many bytes in milliseconds.
      return CanvasBitmap.createFromBytes(
        creator,
        IBuffer.fromBuffer(pixels),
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
