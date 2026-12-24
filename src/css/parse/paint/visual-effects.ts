import { FilterStepKind } from "./filters.ts";
import { MASK_LAYER } from "./mask/mask-schema.ts";
import { z } from "zod";

// What `filter`, `backdrop-filter`, `mix-blend-mode` and the masks
// of one element say together: the one effect graph its visual is drawn
// through. The build lowers the declarations to this, the window reads it back.

const FILTER_STEP = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal(FilterStepKind.BLUR),
    radius: z.number()
  }),
  z.object({
    kind: z.literal(FilterStepKind.MATRIX),
    values: z.array(z.number())
  }),
  z.object({
    kind: z.literal(FilterStepKind.SHADOW),
    x: z.number(),
    y: z.number(),
    radius: z.number(),
    color: z.string()
  })
]);

const VISUAL_EFFECTS = z.object({
  filter: z.array(FILTER_STEP),
  backdrop: z.array(FILTER_STEP),
  blend: z.string().nullable(),
  /** The layers of the mask, the first on top; none for no mask */
  mask: z.array(MASK_LAYER)
});

/** An element's filter, backdrop filter, blend mode and mask, in the terms of an effect graph. */
export type VisualEffects = z.infer<typeof VISUAL_EFFECTS>;

/** The `mix-blend-mode` keywords other than `normal`. */
export const BLEND_MODES: ReadonlySet<string> = new Set([
  "multiply",
  "screen",
  "overlay",
  "darken",
  "lighten",
  "color-dodge",
  "color-burn",
  "hard-light",
  "soft-light",
  "difference",
  "exclusion",
  "hue",
  "saturation",
  "color",
  "luminosity",
  "plus-lighter",
  "plus-darker"
]);

const NORMAL = "normal";

/** The effects of an element that has none. */
export const NO_EFFECTS: VisualEffects = {
  filter: [],
  backdrop: [],
  blend: null,
  mask: []
};

/** Whether the effects change nothing. */
export function isNoEffect(effects: VisualEffects) {
  const isUnfiltered = effects.filter.length === 0 && effects.backdrop.length === 0;
  return isUnfiltered && effects.blend === null && effects.mask.length === 0;
}

/** The effects a write of the CSS runtime carries, from its JSON. */
export function readVisualEffects(json: string) {
  return VISUAL_EFFECTS.parse(JSON.parse(json));
}

/** The JSON a write carries. */
export function writeVisualEffects(effects: VisualEffects) {
  return JSON.stringify(effects);
}

/**
 * A `mix-blend-mode` value: `normal` (null) or a keyword of `BLEND_MODES`
 * (kept as written, in lower case); `reason` for anything else.
 */
export function parseBlendMode(text: string) {
  const word = text.trim().toLowerCase();
  const isNormal = word === NORMAL;
  if (isNormal) {
    return {
      isValid: true,
      mode: null
    } as const;
  }

  const isKnown = BLEND_MODES.has(word);
  return isKnown ? {
    isValid: true,
    mode: word
  } as const : {
    isValid: false,
    reason: `${text} is not a blend mode (normal, multiply, screen, overlay, darken, lighten, color-dodge, color-burn, hard-light, soft-light, difference, exclusion, hue, saturation, color, luminosity, plus-lighter or plus-darker)`
  } as const;
}
