import matrices from "./color-matrices.json" with { type: "json" };

/** Three channels in their space's own units (see `Color`). */
export type Triple = readonly [number, number, number];

/** The matrices of color-matrices.json, by what they convert. */
export const ColorMatrix = {
  XYZ_D50_TO_D65: "xyzD50ToD65",
  XYZ_D65_TO_D50: "xyzD65ToD50",
  XYZ_TO_LINEAR: "xyzD65ToLinear",
  LINEAR_TO_XYZ: "linearToXyz",
  OKLAB_TO_LMS: "oklabToLms",
  LMS_TO_LINEAR: "lmsToLinear",
  LINEAR_TO_LMS: "linearToLms",
  LMS_TO_OKLAB: "lmsToOklab",
  DISPLAY_P3_TO_XYZ: "displayP3ToXyz",
  XYZ_TO_DISPLAY_P3: "displayP3FromXyz",
  A98_TO_XYZ: "a98ToXyz",
  XYZ_TO_A98: "a98FromXyz",
  REC2020_TO_XYZ: "rec2020ToXyz",
  XYZ_TO_REC2020: "rec2020FromXyz",
  PROPHOTO_TO_XYZ_D50: "prophotoToXyz",
  XYZ_D50_TO_PROPHOTO: "prophotoFromXyz",
  D50_WHITE: "d50White"
} as const;

/** One of the matrices in `ColorMatrix`. */
export type ColorMatrix = (typeof ColorMatrix)[keyof typeof ColorMatrix];

const FIRST = 0;
const SECOND = 1;
const THIRD = 2;

/** One row of a conversion matrix, or the only row of a white point. */
export function matrixRow({ matrix, row }: {
  matrix: ColorMatrix;
  row: number;
}) {
  const [first = 0, second = 0, third = 0] = matrices[matrix][row] ?? [];
  return [first, second, third] as const;
}

/** A vector through a conversion matrix. */
export function multiply({ matrix, vector }: {
  matrix: ColorMatrix;
  vector: Triple;
}) {
  function product(row: number) {
    const [first, second, third] = matrixRow({
      matrix,
      row
    });
    return first * vector[0] + second * vector[1] + third * vector[2];
  }

  return [product(FIRST), product(SECOND), product(THIRD)] as const;
}

/** Each channel of a triple through a function. */
export function mapTriple({ triple, map }: {
  triple: Triple;
  map(value: number): number;
}) {
  return [map(triple[0]), map(triple[1]), map(triple[2])] as const;
}
