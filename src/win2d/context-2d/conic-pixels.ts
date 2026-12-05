// The pixels of a conic gradient, apart from what draws them (the canvas's
// image brush, a CSS background's bitmap): plain numbers, no WinRT.

const BYTES_PER_PIXEL = 4;
// The colors around the circle: finer than one pixel at the edge of the largest bitmap.
const STEPS = 8192;
const MAX_CHANNEL = 255;
// From the corner of a pixel (or a step) to its middle.
const HALF = 0.5;
const FULL_TURN = 2 * Math.PI;

/** A color stop of a conic gradient: where it is, in turns from the start, and its color. */
export interface ConicStop {
  readonly position: number;
  readonly color: {
    readonly a: number;
    readonly r: number;
    readonly g: number;
    readonly b: number;
  };
}

// The color at a place around the circle, as premultiplied BGRA.
function bgraAt({ stops, position }: {
  stops: readonly ConicStop[];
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

// A place folded into the span from the first to the last stop, which repeats.
function folded({ stops, position }: {
  stops: readonly ConicStop[];
  position: number;
}) {
  const first = stops[0]?.position ?? 0;
  const period = (stops.at(-1)?.position ?? 1) - first;
  const hasPeriod = period > 0;
  return hasPeriod ? first + ((position - first) % period + period) % period : first + period;
}

// One number per color, in the machine's byte order, so a pixel is one write.
function colorsAround({ stops, isRepeating }: {
  stops: readonly ConicStop[];
  isRepeating: boolean;
}) {
  const colorBytes = new Uint8Array(STEPS * BYTES_PER_PIXEL);
  for (let i = 0; i < STEPS; i++) {
    const position = (i + HALF) / STEPS;
    const color = bgraAt({
      stops,
      position: isRepeating ? folded({
        stops,
        position
      }) : position
    });
    colorBytes.set(color, i * BYTES_PER_PIXEL);
  }

  return new Uint32Array(colorBytes.buffer);
}

/**
 * A bitmap of `width` by `height` pixels (premultiplied BGRA, row by row) that
 * covers a box of `box` units, with the gradient turning clockwise around
 * `center` (in those units) from `from` turns past the x axis.
 */
export function conicPixels({ stops, width, height, box, center, from, isRepeating }: {
  stops: readonly ConicStop[];
  width: number;
  height: number;
  box: {
    width: number;
    height: number;
  };
  center: {
    x: number;
    y: number;
  };
  from: number;
  isRepeating: boolean;
}) {
  const colors = colorsAround({
    stops,
    isRepeating
  });
  const pixels = new Uint32Array(width * height);
  const columnUnits = box.width / width;
  const rowUnits = box.height / height;
  for (let row = 0; row < height; row++) {
    const y = (row + HALF) * rowUnits - center.y;
    for (let column = 0; column < width; column++) {
      const x = (column + HALF) * columnUnits - center.x;
      const turns = Math.atan2(y, x) / FULL_TURN - from;
      const step = Math.floor((turns - Math.floor(turns)) * STEPS);
      pixels[row * width + column] = colors[Math.min(step, STEPS - 1)] ?? 0;
    }
  }

  return new Uint8Array(pixels.buffer);
}
