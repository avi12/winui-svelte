// The transfer functions of the RGB spaces CSS names: a channel to light and
// back, extended to negative values, which stand for colors outside the space.

/** A channel to light (`decode`) and light to a channel (`encode`). */
interface Transfer {
  decode(value: number): number;
  encode(value: number): number;
}

const SRGB_THRESHOLD = 0.04045;
const SRGB_LIGHT_THRESHOLD = 0.0031308;
const SRGB_SLOPE = 12.92;
const SRGB_SCALE = 1.055;
const SRGB_OFFSET = 0.055;
const SRGB_EXPONENT = 2.4;
const A98_NUMERATOR = 563;
const A98_DENOMINATOR = 256;
const REC2020_EXPONENT = 2.4;
const PROPHOTO_EXPONENT = 1.8;
const PROPHOTO_SLOPE = 16;
const PROPHOTO_STEPS = 512;

function signed({ value, curve }: {
  value: number;
  curve(magnitude: number): number;
}) {
  return Math.sign(value) * curve(Math.abs(value));
}

function powerTransfer(exponent: number) {
  return {
    decode: value => signed({
      value,
      curve: magnitude => magnitude ** exponent
    }),
    encode: value => signed({
      value,
      curve: magnitude => magnitude ** (1 / exponent)
    })
  } satisfies Transfer;
}

function decodeSrgb(magnitude: number) {
  const isLinearRange = magnitude <= SRGB_THRESHOLD;
  return isLinearRange ? magnitude / SRGB_SLOPE : ((magnitude + SRGB_OFFSET) / SRGB_SCALE) ** SRGB_EXPONENT;
}

function encodeSrgb(magnitude: number) {
  const isLinearRange = magnitude <= SRGB_LIGHT_THRESHOLD;
  return isLinearRange ? magnitude * SRGB_SLOPE : SRGB_SCALE * magnitude ** (1 / SRGB_EXPONENT) - SRGB_OFFSET;
}

function decodeProphoto(magnitude: number) {
  const isLinearRange = magnitude <= PROPHOTO_SLOPE / PROPHOTO_STEPS;
  return isLinearRange ? magnitude / PROPHOTO_SLOPE : magnitude ** PROPHOTO_EXPONENT;
}

function encodeProphoto(magnitude: number) {
  const isLinearRange = magnitude < 1 / PROPHOTO_STEPS;
  return isLinearRange ? magnitude * PROPHOTO_SLOPE : magnitude ** (1 / PROPHOTO_EXPONENT);
}

/** sRGB's, which Display P3 shares. */
export const SRGB_TRANSFER: Transfer = {
  decode: value => signed({
    value,
    curve: decodeSrgb
  }),
  encode: value => signed({
    value,
    curve: encodeSrgb
  })
};

/** ProPhoto RGB's. */
export const PROPHOTO_TRANSFER: Transfer = {
  decode: value => signed({
    value,
    curve: decodeProphoto
  }),
  encode: value => signed({
    value,
    curve: encodeProphoto
  })
};

/** Adobe RGB (1998)'s. */
export function a98Transfer() {
  return powerTransfer(A98_NUMERATOR / A98_DENOMINATOR);
}

/** Rec. 2020's, as CSS reads it: a display's plain 2.4 gamma. */
export function rec2020Transfer() {
  return powerTransfer(REC2020_EXPONENT);
}
