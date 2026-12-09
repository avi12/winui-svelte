const CHANNELS = 4;
const RED = 0;
const GREEN = 1;
const BLUE = 2;
const ALPHA = 3;

// round(value / 255) in integers, exact for a product of two bytes.
const ROUNDING = 128;
const BYTE_BITS = 8;

function scaled({ channel, alpha }: {
  channel: number;
  alpha: number;
}) {
  const biased = channel * alpha + ROUNDING;
  return (biased + (biased >> BYTE_BITS)) >> BYTE_BITS;
}

/**
 * Multiplies the color of 4-byte pixels (alpha last) by their alpha, from
 * `source` into `target`, which may be the same array.
 *
 * @param options - The arrays, of one length, and `isSwapped`: whether red and
 *   blue change places on the way (RGBA to BGRA and back).
 */
export function premultiply({ source, target, isSwapped }: {
  source: Uint8Array | Uint8ClampedArray;
  target: Uint8Array | Uint8ClampedArray;
  isSwapped: boolean;
}) {
  const first = isSwapped ? BLUE : RED;
  const last = isSwapped ? RED : BLUE;
  for (let i = 0; i < source.length; i += CHANNELS) {
    const alpha = source[i + ALPHA] ?? 0;
    const leading = source[i + first] ?? 0;
    const green = source[i + GREEN] ?? 0;
    const trailing = source[i + last] ?? 0;
    target[i + RED] = scaled({
      channel: leading,
      alpha
    });
    target[i + GREEN] = scaled({
      channel: green,
      alpha
    });
    target[i + BLUE] = scaled({
      channel: trailing,
      alpha
    });
    target[i + ALPHA] = alpha;
  }
}
