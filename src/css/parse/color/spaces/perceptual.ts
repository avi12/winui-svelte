import { ColorMatrix, mapTriple, matrixRow, multiply } from "./matrices.ts";
import type { Triple } from "./matrices.ts";

// Lab and OKLab, and the polar form both share.

const CUBE = 3;
const HALF_TURN = 180;
const FULL_TURN = 360;
const LAB_DENOMINATOR = 24389;
const LAB_KAPPA_NUMERATOR = 27;
const LAB_EPSILON_NUMERATOR = 216;
const LAB_KAPPA = LAB_DENOMINATOR / LAB_KAPPA_NUMERATOR;
const LAB_EPSILON = LAB_EPSILON_NUMERATOR / LAB_DENOMINATOR;
const LAB_OFFSET = 16;
const LAB_DIVISOR = 116;
const A_DIVISOR = 500;
const B_DIVISOR = 200;

function toDegrees(radians: number) {
  const degrees = radians * HALF_TURN / Math.PI;
  return (degrees % FULL_TURN + FULL_TURN) % FULL_TURN;
}

/** Lightness, chroma and hue as lightness, a and b. */
export function fromPolar([lightness, chroma, hue]: Triple) {
  const radians = hue * Math.PI / HALF_TURN;
  return [lightness, chroma * Math.cos(radians), chroma * Math.sin(radians)] as const;
}

/** Lightness, a and b as lightness, chroma and hue. */
export function toPolar([lightness, axisA, axisB]: Triple) {
  return [lightness, Math.hypot(axisA, axisB), toDegrees(Math.atan2(axisB, axisA))] as const;
}

function d50White() {
  return matrixRow({
    matrix: ColorMatrix.D50_WHITE,
    row: 0
  });
}

function expandLab(value: number) {
  const isCubic = value ** CUBE > LAB_EPSILON;
  return isCubic ? value ** CUBE : (LAB_DIVISOR * value - LAB_OFFSET) / LAB_KAPPA;
}

function compressLab(value: number) {
  const isCubic = value > LAB_EPSILON;
  return isCubic ? Math.cbrt(value) : (LAB_KAPPA * value + LAB_OFFSET) / LAB_DIVISOR;
}

/** Lab as XYZ for a D50 white. */
export function labToXyzD50([lightness, axisA, axisB]: Triple) {
  const scaledY = (lightness + LAB_OFFSET) / LAB_DIVISOR;
  const scaledX = axisA / A_DIVISOR + scaledY;
  const scaledZ = scaledY - axisB / B_DIVISOR;
  const isCubicLuminance = lightness > LAB_KAPPA * LAB_EPSILON;
  const white = d50White();
  return [
    expandLab(scaledX) * white[0],
    isCubicLuminance ? scaledY ** CUBE : lightness / LAB_KAPPA,
    expandLab(scaledZ) * white[2]
  ] as const;
}

/** XYZ for a D50 white as Lab. */
export function xyzD50ToLab(xyz: Triple) {
  const white = d50White();
  const scaledX = compressLab(xyz[0] / white[0]);
  const scaledY = compressLab(xyz[1]);
  const scaledZ = compressLab(xyz[2] / white[2]);
  return [
    LAB_DIVISOR * scaledY - LAB_OFFSET,
    A_DIVISOR * (scaledX - scaledY),
    B_DIVISOR * (scaledY - scaledZ)
  ] as const;
}

/** OKLab as linear sRGB. */
export function oklabToLinear(oklab: Triple) {
  return multiply({
    matrix: ColorMatrix.LMS_TO_LINEAR,
    vector: mapTriple({
      triple: multiply({
        matrix: ColorMatrix.OKLAB_TO_LMS,
        vector: oklab
      }),
      map: channel => channel ** CUBE
    })
  });
}

/** Linear sRGB as OKLab. */
export function linearToOklab(linear: Triple) {
  return multiply({
    matrix: ColorMatrix.LMS_TO_OKLAB,
    vector: mapTriple({
      triple: multiply({
        matrix: ColorMatrix.LINEAR_TO_LMS,
        vector: linear
      }),
      map: Math.cbrt
    })
  });
}
