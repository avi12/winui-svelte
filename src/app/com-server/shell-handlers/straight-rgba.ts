import { swapRedBlue } from "#src/web-apis/images/image-pixels.js";

const CHANNELS = 4;
const ALPHA = 3;
const MAX_CHANNEL = 255;

/**
 * Straight-alpha RGBA from the premultiplied BGRA of a XAML render.
 *
 * @param bgra - Premultiplied BGRA pixels.
 * @returns The same pixels, straight RGBA.
 */
export function straightRgbaOf(bgra: Uint8Array) {
  const rgba = swapRedBlue(bgra);
  for (let i = 0; i < rgba.length; i += CHANNELS) {
    const alpha = rgba[i + ALPHA] ?? MAX_CHANNEL;
    const isPartial = alpha > 0 && alpha < MAX_CHANNEL;
    if (!isPartial) {
      continue;
    }

    for (let channel = 0; channel < ALPHA; channel += 1) {
      const value = rgba[i + channel] ?? 0;
      rgba[i + channel] = Math.min(MAX_CHANNEL, Math.round(value * MAX_CHANNEL / alpha));
    }
  }

  return rgba;
}
