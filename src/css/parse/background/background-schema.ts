import { GradientSpecKind } from "#src/css/parse/gradient/shared.js";
import { CONIC_SPEC } from "#src/css/parse/gradient/spec.js";
import { GeometryBox } from "#src/css/parse/paint/clip/geometry-boxes.js";
import { MASK_LAYER, NO_CLIP } from "#src/css/parse/paint/mask/mask-schema.js";
import { z } from "zod";

// The layers of an element's background as they travel to a window: laid out as
// the layers of a mask are, over a color, each blended with what is below it.

const LAYER = MASK_LAYER.extend({
  source: z.union([MASK_LAYER.shape.source, z.object({
    kind: z.literal(GradientSpecKind.CONIC),
    spec: CONIC_SPEC
  })]),
  /** Pixels of the image file to a px, from an `image-set()`; absent for one */
  density: z.number().optional(),
  /** A `background-blend-mode` other than `normal` */
  blend: z.string().optional()
});

const BACKGROUND = z.object({
  /** A color as XAML writes it, or a brush of WinUI's by its key; null for none */
  color: z.union([z.string(), z.object({ key: z.string() })]).nullable(),
  /** The box the color is painted in; absent for the border box */
  clip: z.enum([...Object.values(GeometryBox), NO_CLIP]).optional(),
  /** The first is on top */
  layers: z.array(LAYER)
});

/** One image of a background, and where its tiles go. */
export type BackgroundLayer = z.infer<typeof LAYER>;

/** A background that is painted in layers. */
export type BackgroundSpec = z.infer<typeof BACKGROUND>;

/** The background a write of the CSS runtime carries, from its JSON. */
export function readBackgroundSpec(json: string) {
  return BACKGROUND.parse(JSON.parse(json));
}
