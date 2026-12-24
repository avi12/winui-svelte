import { convertColor, Space } from "#src/css/parse/color/spaces/color-spaces.js";
import type { Color } from "#src/css/parse/color/spaces/color-spaces.js";

// WCAG 2's contrast: a flare of light on both sides of the ratio.
const FLARE = 0.05;

/** `contrast-color()`: white or black, whichever contrasts more with the color; white where they tie. */
export function contrastColor(color: Color) {
  const luminance = convertColor({
    color,
    space: Space.XYZ
  }).channels[1];
  const againstWhite = (1 + FLARE) / (luminance + FLARE);
  const againstBlack = (luminance + FLARE) / FLARE;
  const channel = Number(againstWhite >= againstBlack);
  return {
    space: Space.SRGB,
    channels: [channel, channel, channel],
    alpha: 1
  } satisfies Color;
}
