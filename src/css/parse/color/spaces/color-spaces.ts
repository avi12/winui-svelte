import { hslToSrgb, hwbToSrgb, srgbToHsl, srgbToHwb } from "./hue-based.ts";
import { ColorMatrix, mapTriple, multiply } from "./matrices.ts";
import type { Triple } from "./matrices.ts";
import { fromPolar, labToXyzD50, linearToOklab, oklabToLinear, toPolar, xyzD50ToLab } from "./perceptual.ts";
import { a98Transfer, PROPHOTO_TRANSFER, rec2020Transfer, SRGB_TRANSFER } from "./transfer.ts";

export type { Triple } from "./matrices.ts";

// Converting a color between the spaces CSS Color 4 names, through linear sRGB.
// Build time only: the matrices are read from color-matrices.json when needed.

/** The spaces `color()`, `color-mix()`, the color functions and gradients work in. */
export const Space = {
  SRGB: "srgb",
  SRGB_LINEAR: "srgb-linear",
  DISPLAY_P3: "display-p3",
  DISPLAY_P3_LINEAR: "display-p3-linear",
  A98_RGB: "a98-rgb",
  PROPHOTO_RGB: "prophoto-rgb",
  REC2020: "rec2020",
  XYZ: "xyz",
  XYZ_D50: "xyz-d50",
  LAB: "lab",
  LCH: "lch",
  OKLAB: "oklab",
  OKLCH: "oklch",
  HSL: "hsl",
  HWB: "hwb"
} as const;

/** One of the spaces in `Space`. */
export type Space = (typeof Space)[keyof typeof Space];

/** Which channels of a color were written `none`. */
export type Missing = readonly [boolean, boolean, boolean];

/**
 * A color in a space. The channels are: red green blue in 0 to 1 for the RGB
 * spaces; X Y Z for xyz and xyz-d50; lightness 0 to 100 and a b or chroma hue
 * for lab and lch; lightness 0 to 1 and a b or chroma hue for oklab and oklch;
 * hue in degrees then saturation and lightness in 0 to 1 for hsl; hue then
 * whiteness and blackness in 0 to 1 for hwb. A missing (`none`) channel is 0.
 */
export interface Color {
  space: Space;
  channels: Triple;
  alpha: number;
  /** Absent when no channel is missing. */
  missing?: Missing;
  isAlphaMissing?: boolean;
}

interface Conversion {
  toLinear(channels: Triple): Triple;
  fromLinear(linear: Triple): Triple;
}

function chain({ vector, matrices }: {
  vector: Triple;
  matrices: readonly ColorMatrix[];
}) {
  let result = vector;
  for (const matrix of matrices) {
    result = multiply({
      matrix,
      vector: result
    });
  }

  return result;
}

function xyzD50ToLinear(vector: Triple) {
  return chain({
    vector,
    matrices: [ColorMatrix.XYZ_D50_TO_D65, ColorMatrix.XYZ_TO_LINEAR]
  });
}

function linearToXyzD50(vector: Triple) {
  return chain({
    vector,
    matrices: [ColorMatrix.LINEAR_TO_XYZ, ColorMatrix.XYZ_D65_TO_D50]
  });
}

// An RGB space by its matrices: its light to sRGB's light, and back.
function fromLight({ vector, matrix }: {
  vector: Triple;
  matrix: ColorMatrix;
}) {
  return chain({
    vector,
    matrices: [matrix, ColorMatrix.XYZ_TO_LINEAR]
  });
}

function toLight({ vector, matrix }: {
  vector: Triple;
  matrix: ColorMatrix;
}) {
  return chain({
    vector,
    matrices: [ColorMatrix.LINEAR_TO_XYZ, matrix]
  });
}

function decoded(channels: Triple) {
  return mapTriple({
    triple: channels,
    map: SRGB_TRANSFER.decode
  });
}

function encoded(linear: Triple) {
  return mapTriple({
    triple: linear,
    map: SRGB_TRANSFER.encode
  });
}

const CONVERSIONS: Readonly<Record<Space, Conversion>> = {
  [Space.SRGB]: {
    toLinear: decoded,
    fromLinear: encoded
  },
  [Space.SRGB_LINEAR]: {
    toLinear: channels => channels,
    fromLinear: linear => linear
  },
  [Space.DISPLAY_P3]: {
    toLinear: channels => fromLight({
      vector: decoded(channels),
      matrix: ColorMatrix.DISPLAY_P3_TO_XYZ
    }),
    fromLinear: linear => encoded(
      toLight({
        vector: linear,
        matrix: ColorMatrix.XYZ_TO_DISPLAY_P3
      })
    )
  },
  [Space.DISPLAY_P3_LINEAR]: {
    toLinear: channels => fromLight({
      vector: channels,
      matrix: ColorMatrix.DISPLAY_P3_TO_XYZ
    }),
    fromLinear: linear => toLight({
      vector: linear,
      matrix: ColorMatrix.XYZ_TO_DISPLAY_P3
    })
  },
  [Space.A98_RGB]: {
    toLinear: channels => fromLight({
      vector: mapTriple({
        triple: channels,
        map: a98Transfer().decode
      }),
      matrix: ColorMatrix.A98_TO_XYZ
    }),
    fromLinear: linear => mapTriple({
      triple: toLight({
        vector: linear,
        matrix: ColorMatrix.XYZ_TO_A98
      }),
      map: a98Transfer().encode
    })
  },
  [Space.PROPHOTO_RGB]: {
    toLinear: channels => xyzD50ToLinear(
      multiply({
        matrix: ColorMatrix.PROPHOTO_TO_XYZ_D50,
        vector: mapTriple({
          triple: channels,
          map: PROPHOTO_TRANSFER.decode
        })
      })
    ),
    fromLinear: linear => mapTriple({
      triple: multiply({
        matrix: ColorMatrix.XYZ_D50_TO_PROPHOTO,
        vector: linearToXyzD50(linear)
      }),
      map: PROPHOTO_TRANSFER.encode
    })
  },
  [Space.REC2020]: {
    toLinear: channels => fromLight({
      vector: mapTriple({
        triple: channels,
        map: rec2020Transfer().decode
      }),
      matrix: ColorMatrix.REC2020_TO_XYZ
    }),
    fromLinear: linear => mapTriple({
      triple: toLight({
        vector: linear,
        matrix: ColorMatrix.XYZ_TO_REC2020
      }),
      map: rec2020Transfer().encode
    })
  },
  [Space.XYZ]: {
    toLinear: channels => multiply({
      matrix: ColorMatrix.XYZ_TO_LINEAR,
      vector: channels
    }),
    fromLinear: linear => multiply({
      matrix: ColorMatrix.LINEAR_TO_XYZ,
      vector: linear
    })
  },
  [Space.XYZ_D50]: {
    toLinear: xyzD50ToLinear,
    fromLinear: linearToXyzD50
  },
  [Space.LAB]: {
    toLinear: channels => xyzD50ToLinear(labToXyzD50(channels)),
    fromLinear: linear => xyzD50ToLab(linearToXyzD50(linear))
  },
  [Space.LCH]: {
    toLinear: channels => xyzD50ToLinear(labToXyzD50(fromPolar(channels))),
    fromLinear: linear => toPolar(xyzD50ToLab(linearToXyzD50(linear)))
  },
  [Space.OKLAB]: {
    toLinear: oklabToLinear,
    fromLinear: linearToOklab
  },
  [Space.OKLCH]: {
    toLinear: channels => oklabToLinear(fromPolar(channels)),
    fromLinear: linear => toPolar(linearToOklab(linear))
  },
  [Space.HSL]: {
    toLinear: channels => decoded(hslToSrgb(channels)),
    fromLinear: linear => srgbToHsl(encoded(linear))
  },
  [Space.HWB]: {
    toLinear: channels => decoded(hwbToSrgb(channels)),
    fromLinear: linear => srgbToHwb(encoded(linear))
  }
};

/** The same color in another space (channels may fall outside the space's gamut); a missing channel becomes 0. */
export function convertColor({ color, space }: {
  color: Color;
  space: Space;
}) {
  const isSame = color.space === space;
  if (isSame) {
    return color;
  }

  return {
    space,
    channels: CONVERSIONS[space].fromLinear(CONVERSIONS[color.space].toLinear(color.channels)),
    alpha: color.alpha
  } satisfies Color;
}

const HUE_INDEXES = new Map<Space, number>([
  [Space.HSL, 0],
  [Space.HWB, 0],
  [Space.LCH, 2],
  [Space.OKLCH, 2]
]);

/** The index of a space's hue channel, or null when it has none. */
export function hueIndex(space: Space) {
  return HUE_INDEXES.get(space) ?? null;
}
