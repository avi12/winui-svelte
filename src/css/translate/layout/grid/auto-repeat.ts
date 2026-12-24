import type { FlowingGrid } from "./grid-flow-properties.ts";

/** The room across a flowing grid, in px. */
export interface Room {
  readonly available: number;
  readonly gap: number;
}

const BOUND_SEPARATOR = ":";

/**
 * How big a track in WinUI's spelling is when it is counted, in px: its size,
 * else its maximum, else its minimum; null for one that only its content sizes.
 */
export function trackPixels(length: string) {
  const [size = "", min = "", max = ""] = length.split(BOUND_SEPARATOR);
  const isStar = size.endsWith("*");
  const found = [size, isStar ? "" : max, min].map(text => text === "" ? Number.NaN : Number(text)).find(pixels => !Number.isNaN(pixels));
  return found ?? null;
}

/** The px a list of tracks takes at least. */
export function totalPixels(lengths: readonly string[]) {
  let pixels = 0;
  for (const length of lengths) {
    pixels += trackPixels(length) ?? 0;
  }

  return pixels;
}

/**
 * The tracks across a flowing grid: the ones it lists, with a repeated part as
 * often as it fits (once at least). `used` is how many tracks the children
 * need, past which `auto-fit` keeps none.
 */
export function acrossTracks({ grid, room, used }: {
  grid: FlowingGrid;
  room: Room;
  used: number;
}) {
  const { across, repeat } = grid;
  if (repeat === null) {
    return across;
  }

  const { pattern, after, isFit } = repeat;
  const fixed = across.length + after.length;
  const left = room.available - totalPixels([...across, ...after]) - room.gap * (fixed - 1);
  const fitting = Math.max(1, Math.floor(left / (totalPixels(pattern) + room.gap * pattern.length)));
  const needed = Math.max(1, Math.ceil((used - fixed) / pattern.length));
  const count = isFit ? Math.min(fitting, needed) : fitting;
  return [...across, ...Array.from({ length: count }, () => pattern).flat(), ...after];
}
