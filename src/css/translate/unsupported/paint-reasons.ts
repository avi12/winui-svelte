import type { UnsupportedArea } from "./area.ts";

const OPT_IN = "is read from a component's <style> block, which opts the window into its parser; a style attribute alone cannot";

/** Backgrounds, borders, shadows, filters, masks, clips and shapes. */
export const PAINT_REASONS: UnsupportedArea = {
  properties: [
    {
      names: ["background-image"],
      reason: `a gradient ${OPT_IN}`
    },
    {
      names: ["box-shadow"],
      reason: `a shadow ${OPT_IN}`
    },
    {
      names: ["filter"],
      reason: `a filter ${OPT_IN}`
    },
    {
      names: ["backdrop-filter"],
      reason: `a backdrop filter ${OPT_IN}`
    },
    {
      names: ["clip-path"],
      reason: `a clip ${OPT_IN}`
    },
    {
      names: ["mix-blend-mode"],
      reason: `a blend mode ${OPT_IN}`
    },
    {
      names: ["mask", "mask-image"],
      reason: `a mask ${OPT_IN}`
    }
  ],
  values: []
};
