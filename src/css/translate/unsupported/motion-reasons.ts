import type { UnsupportedArea } from "./area.ts";

const OPT_IN = "is read from a component's <style> block, which opts the window into its parser; a style attribute alone cannot";

/** Transforms, transitions, animations, scrolling and view transitions. */
export const MOTION_REASONS: UnsupportedArea = {
  properties: [
    {
      names: ["transform"],
      reason: `a transform ${OPT_IN}`
    },
    {
      names: ["transition"],
      reason: `a transition ${OPT_IN}`
    },
    {
      names: ["animation"],
      reason: `an animation ${OPT_IN}`
    },
    {
      names: ["view-transition-class"],
      reason: "the picture a WinUI connected animation flies is no element a rule can match; view-transition-name pairs the elements"
    }
  ],
  values: []
};
