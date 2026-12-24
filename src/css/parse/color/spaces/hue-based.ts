import { mapTriple } from "./matrices.ts";
import type { Triple } from "./matrices.ts";

// HSL and HWB: sRGB by its hue.

const CUBE_CORNERS = 3;
const ACHROMATIC = 1e-7;
const HUE_SECTORS = 6;
const HUE_STEP = 30;
const BLUE_SECTOR = 4;
const HUE_WRAP = 12;
const HSL_PEAK = 9;
const RED_OFFSET = 0;
const GREEN_OFFSET = 8;
const BLUE_OFFSET = 4;
const SECTOR_DEGREES = 60;
const FULL_TURN = 360;

/** HSL as sRGB. */
export function hslToSrgb([hue, saturation, lightness]: Triple) {
  const turned = (hue % FULL_TURN + FULL_TURN) % FULL_TURN;
  const amount = saturation * Math.min(lightness, 1 - lightness);
  function channel(offset: number) {
    const position = (offset + turned / HUE_STEP) % HUE_WRAP;
    return lightness - amount * Math.max(-1, Math.min(position - CUBE_CORNERS, HSL_PEAK - position, 1));
  }

  return [channel(RED_OFFSET), channel(GREEN_OFFSET), channel(BLUE_OFFSET)] as const;
}

/** sRGB as HSL. */
export function srgbToHsl([red, green, blue]: Triple) {
  const max = Math.max(red, green, blue);
  const min = Math.min(red, green, blue);
  const lightness = (max + min) / 2;
  const delta = max - min;
  const isGray = delta < ACHROMATIC;
  if (isGray) {
    return [0, 0, lightness] as const;
  }

  const saturation = delta / (1 - Math.abs(2 * lightness - 1));
  const hueByMax = new Map([
    [red, (green - blue) / delta + (green < blue ? HUE_SECTORS : 0)],
    [green, (blue - red) / delta + 2],
    [blue, (red - green) / delta + BLUE_SECTOR]
  ]);
  return [(hueByMax.get(max) ?? 0) * SECTOR_DEGREES, saturation, lightness] as const;
}

/** HWB as sRGB. */
export function hwbToSrgb([hue, whiteness, blackness]: Triple) {
  const sum = whiteness + blackness;
  const scale = sum > 1 ? 1 / sum : 1;
  const base = hslToSrgb([hue, 1, 1 / 2]);
  const fill = 1 - sum * scale;
  return mapTriple({
    triple: base,
    map: channel => channel * fill + whiteness * scale
  });
}

/** sRGB as HWB. */
export function srgbToHwb(rgb: Triple) {
  const [hue] = srgbToHsl(rgb);
  return [hue, Math.min(...rgb), 1 - Math.max(...rgb)] as const;
}
