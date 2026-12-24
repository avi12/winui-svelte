import type { ConicSpec } from "#src/css/parse/gradient/spec.js";
import { channelsOf } from "#src/css/parse/gradient/repeat.js";
import { lengthPixels } from "#src/css/parse/paint/clip/clip-length.js";
import { conicPixels } from "#src/win2d/context-2d/paint/conic-pixels.js";

// The bitmap a conic background is: its colors depend on the angle alone, so
// it needs the element's shape, not its exact size, and is stretched over it.

/** The longest side of a conic bitmap, which caps one at 4 MiB. */
export const LARGEST_SIDE = 1024;
// The long side grows in steps, so that a resize rarely asks for a new bitmap.
const SIDE_STEP = 128;
const SHAPE_DIGITS = 3;

interface Fractions {
  readonly x: number;
  readonly y: number;
}
// CSS starts a conic gradient at the top, a quarter turn before the x axis.
const TOP = -0.25;

/** The pixels a conic bitmap has on an element of this size, and the element's shape (width over height). */
export function conicBitmapSize({ width, height, scale }: {
  width: number;
  height: number;
  scale: number;
}) {
  const aspect = Number((width / height).toPrecision(SHAPE_DIGITS));
  const long = Math.min(LARGEST_SIDE, Math.ceil(Math.max(width, height) * scale / SIDE_STEP) * SIDE_STEP);
  const short = Math.max(1, Math.round(long * Math.min(aspect, 1 / aspect)));
  const isWide = aspect >= 1;
  return {
    width: isWide ? long : short,
    height: isWide ? short : long,
    aspect
  };
}

/** Where the center of a conic gradient is on an element of this size, as fractions of it. */
export function conicCenter({ spec, width, height }: {
  spec: ConicSpec;
  width: number;
  height: number;
}) {
  function fraction({ length, reference }: Parameters<typeof lengthPixels>[0]) {
    return Number(
             (lengthPixels({
      length,
      reference
    }) / reference).toPrecision(SHAPE_DIGITS)
           );
  }

  return {
    x: fraction({
      length: spec.center.x,
      reference: width
    }),
    y: fraction({
      length: spec.center.y,
      reference: height
    })
  } satisfies Fractions;
}

/** The premultiplied BGRA pixels of a conic background of that size, turning around `center`. */
export function conicBitmapPixels({ spec, width, height, aspect, center }: ReturnType<typeof conicBitmapSize> & {
  spec: ConicSpec;
  center: Fractions;
}) {
  return conicPixels({
    stops: spec.stops.map(({ color, offset }) => {
      const [alpha = 0, red = 0, green = 0, blue = 0] = channelsOf(color);
      return {
        position: offset,
        color: {
          a: alpha,
          r: red,
          g: green,
          b: blue
        }
      };
    }),
    width,
    height,
    box: {
      width: aspect,
      height: 1
    },
    center: {
      x: center.x * aspect,
      y: center.y
    },
    from: spec.from + TOP,
    isRepeating: spec.isRepeating
  });
}
