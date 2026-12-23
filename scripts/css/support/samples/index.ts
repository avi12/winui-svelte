import { AT_RULE_SAMPLES } from "./at-rules.ts";
import { COLOR_SAMPLES } from "./colors.ts";
import { FUNCTION_SAMPLES } from "./functions.ts";
import { LAYOUT_SAMPLES } from "./layout.ts";
import { MOTION_SAMPLES } from "./motion.ts";
import { PAINT_SAMPLES } from "./paint.ts";
import { SELECTOR_SAMPLES } from "./selectors.ts";
import { TEXT_SAMPLES } from "./text.ts";

/** Every feature that is tried with more than its own name, by its key. */
export function allSamples() {
  return new Map([
    ...AT_RULE_SAMPLES,
    ...COLOR_SAMPLES,
    ...FUNCTION_SAMPLES,
    ...LAYOUT_SAMPLES,
    ...MOTION_SAMPLES,
    ...PAINT_SAMPLES,
    ...SELECTOR_SAMPLES,
    ...TEXT_SAMPLES
  ]);
}
