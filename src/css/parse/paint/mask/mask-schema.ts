import { GeometryBox } from "#src/css/parse/paint/clip/geometry-boxes.js";
import { LENGTH, PLACE } from "#src/css/parse/paint/clip/clip-length.js";
import { GradientSpecKind } from "#src/css/parse/gradient/shared.js";
import { z } from "zod";

// The layers of an element's mask as they travel to a window: what each is
// painted from, and where its tiles go. What CSS has by default is left out.

/** What a mask is painted from. */
export const MaskSourceKind = {
  IMAGE: "image",
  GRADIENT: "gradient",
  /** A gradient with px stops, whose terms wait for the size of the tile */
  SIZED: "sized"
} as const;

/** What a mask is painted from. */
type MaskSourceKind = (typeof MaskSourceKind)[keyof typeof MaskSourceKind];

/** How the tiles of a mask fill one axis; `repeat` is the default and has no word here. */
export const MaskTiling = {
  ONCE: "no-repeat",
  SPACE: "space",
  ROUND: "round"
} as const;

/** One of the `MaskTiling` values. */
export type MaskTiling = (typeof MaskTiling)[keyof typeof MaskTiling];

/** How a mask layer meets the layers below it; `add` is the default and has no word here. */
export const MaskOperator = {
  SUBTRACT: "subtract",
  INTERSECT: "intersect",
  EXCLUDE: "exclude"
} as const;

/** One of the `MaskOperator` values. */
export type MaskOperator = (typeof MaskOperator)[keyof typeof MaskOperator];

/** The mask-size keywords that fit the image to its area. */
export const MaskFit = {
  COVER: "cover",
  CONTAIN: "contain"
} as const;

/** The mask-clip that masks what is drawn outside the element too. */
export const NO_CLIP = "no-clip";

const POINT = z.object({
  x: z.number(),
  y: z.number()
});

const BRUSH = {
  stops: z.array(
           z.object({
    color: z.string(),
    offset: z.number()
  })
         ),
  /** Set on a repeating gradient */
  isRepeating: z.boolean().optional(),
  /** Set when the points and radii are px of the tile, not fractions of it */
  isAbsolute: z.boolean().optional()
};

const GRADIENT = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal(GradientSpecKind.LINEAR),
    start: POINT,
    end: POINT,
    ...BRUSH
  }),
  z.object({
    kind: z.literal(GradientSpecKind.RADIAL),
    center: POINT,
    radiusX: z.number(),
    radiusY: z.number(),
    ...BRUSH
  })
]);

/** A gradient of a mask, in the terms of a brush. */
export type MaskGradient = z.infer<typeof GRADIENT>;

const SOURCE = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal(MaskSourceKind.GRADIENT),
    gradient: GRADIENT
  }),
  z.object({
    kind: z.literal(MaskSourceKind.SIZED),
    /** The JSON of the gradient's spec, which resolves against the tile */
    spec: z.string()
  }),
  z.object({
    kind: z.literal(MaskSourceKind.IMAGE),
    url: z.string()
  })
]);

/** What a mask layer is painted from. */
export type MaskSource = z.infer<typeof SOURCE>;

const SIZE = z.union([z.enum(MaskFit), z.object({
  /** Null for auto */
  width: LENGTH.nullable(),
  height: LENGTH.nullable()
})]);


/** One layer of an element's mask. */
export const MASK_LAYER = z.object({
  source: SOURCE,
  /** The box the image is placed in; absent for the border box */
  origin: z.enum(GeometryBox).optional(),
  /** The box the mask shows in; absent for the border box */
  clip: z.enum([...Object.values(GeometryBox), NO_CLIP]).optional(),
  size: SIZE.optional(),
  position: PLACE.optional(),
  across: z.enum(MaskTiling).optional(),
  down: z.enum(MaskTiling).optional(),
  operator: z.enum(MaskOperator).optional(),
  /** Whether the image's lightness is the mask, and not its alpha */
  isLuminance: z.literal(true).optional()
});

/** One layer of an element's mask. */
export type MaskLayer = z.infer<typeof MASK_LAYER>;
