import type { SizeUnit } from "#src/window/display/css-pixels.js";
import { toDevicePixels, toWindowPixels } from "#src/window/display/css-pixels.js";

// A side of the window in device pixels: the prop's, unless the prop is left
// out or the content sets that side.
/** One side of a size, in physical pixels. */
export function sideOf({ value, current, isFitted, unit, scale }: {
  value: number | undefined;
  current: number;
  isFitted: boolean;
  unit: SizeUnit;
  scale: number;
}) {
  const isKept = value === undefined || isFitted;
  if (isKept) {
    return current;
  }

  return toWindowPixels({
    value,
    unit,
    scale
  });
}

// A size limit in device pixels; `fallback` when the app names none.
/** A size limit, in physical pixels. */
export function limitOf({ value, fallback, scale }: {
  value: number | undefined;
  fallback: number;
  scale: number;
}) {
  const isNamed = value !== undefined;
  if (!isNamed) {
    return fallback;
  }

  return toDevicePixels({
    value,
    scale
  });
}

// A prop the app left out is undefined; a guard names the test.
/** Whether an optional prop was set. */
export function isGiven<Value>(value: Value | undefined): value is Value {
  return value !== undefined;
}
