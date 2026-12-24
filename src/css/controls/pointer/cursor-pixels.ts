import type { IconPixels } from "#src/win32/win32-icons.js";

// The magnifiers of `zoom-in` and `zoom-out`, which no Windows cursor scheme
// has: a white lens with a black rim, handle and sign, and a white edge around
// them so they show on any color. Everything is measured in a 32 pixel square.

const DESIGN_SIZE = 32;
const LENS_CENTER = 13;
const LENS_RADIUS = 9;
const RIM = 1;
const EDGE = 1;
const HANDLE_START = 20;
const HANDLE_END = 28;
const HANDLE_HALF_WIDTH = 1.75;
const SIGN_HALF_LENGTH = 4.5;
const SIGN_HALF_WIDTH = 1;
const SUBSAMPLES = 3;
const BYTE_MAX = 255;
const CHANNELS = 4;
const ALPHA_CHANNEL = 3;

/** Where a magnifier points: the middle of its lens, as a share of its size. */
export const LENS_SHARE = LENS_CENTER / DESIGN_SIZE;

// How far a point is from the black parts; negative or 0 on them.
function distanceToInk({ x, y, isPlus }: {
  x: number;
  y: number;
  isPlus: boolean;
}) {
  const [across, down] = [Math.abs(x - LENS_CENTER), Math.abs(y - LENS_CENTER)];
  const rim = Math.abs(Math.hypot(across, down) - LENS_RADIUS) - RIM;
  const along = Math.max(HANDLE_START, Math.min(HANDLE_END, (x + y) / 2));
  const handle = Math.hypot(x - along, y - along) - HANDLE_HALF_WIDTH;
  const minus = Math.max(across - SIGN_HALF_LENGTH, down - SIGN_HALF_WIDTH);
  const upright = Math.max(down - SIGN_HALF_LENGTH, across - SIGN_HALF_WIDTH);
  return Math.min(rim, handle, isPlus ? Math.min(minus, upright) : minus);
}

/** The pixels of a magnifier `size` pixels square, with a plus or a minus in its lens. */
export function magnifierPixels({ size, isPlus }: {
  size: number;
  isPlus: boolean;
}) {
  const bgra = new Uint8Array(size * size * CHANNELS);
  const samples = SUBSAMPLES * SUBSAMPLES;
  for (let iPixel = 0; iPixel < size * size; iPixel++) {
    let inked = 0;
    let lit = 0;
    for (let iSample = 0; iSample < samples; iSample++) {
      const x = (iPixel % size + (iSample % SUBSAMPLES + 1 / 2) / SUBSAMPLES) * DESIGN_SIZE / size;
      const y = (Math.floor(iPixel / size) + (Math.floor(iSample / SUBSAMPLES) + 1 / 2) / SUBSAMPLES) * DESIGN_SIZE / size;
      const distance = distanceToInk({
        x,
        y,
        isPlus
      });
      const isInked = distance <= 0;
      const isInLens = Math.hypot(x - LENS_CENTER, y - LENS_CENTER) <= LENS_RADIUS;
      const isLit = !isInked && (isInLens || distance <= EDGE);
      inked += isInked ? 1 : 0;
      lit += isLit ? 1 : 0;
    }

    const covered = inked + lit;
    const shade = covered === 0 ? 0 : Math.round(lit / covered * BYTE_MAX);
    const iFirst = iPixel * CHANNELS;
    bgra.fill(shade, iFirst, iFirst + ALPHA_CHANNEL);
    bgra[iFirst + ALPHA_CHANNEL] = Math.round(covered / samples * BYTE_MAX);
  }

  return {
    size,
    bgra
  } satisfies IconPixels;
}
