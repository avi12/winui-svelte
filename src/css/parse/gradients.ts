import { parseLinear } from "./gradient/linear.ts";
import { parseRadial } from "./gradient/radial.ts";
import { repeating } from "./gradient/repeat.ts";
import { fail, isFailure } from "./gradient/shared.ts";
import type { Gradient } from "./gradient/shared.ts";
import { splitCommas } from "./values.ts";

export type { Gradient };

const GRADIENT_FUNCTION = /^(repeating-)?(linear|radial|conic)-gradient\((.*)\)$/isu;

/**
 * Reads `linear-gradient()`, `radial-gradient()` or their repeating forms into a WinUI brush's
 * terms. Directions, angles, positions and stops come out as fractions of
 * the bounding box, which is how a WinUI gradient brush maps by default; what
 * that cannot keep exactly is in `warnings`, and what it cannot express at all
 * (a length, a conic gradient, `var()`) is the `reason`.
 */
export function parseGradient(text: string) {
  const match = GRADIENT_FUNCTION.exec(text.trim());
  const isMatchMissing = match === null;
  if (isMatchMissing) {
    return fail(`expected linear-gradient() or radial-gradient(), found "${text}" (an image cannot be a Background in a Style; use an Image element)`);
  }

  const [, prefix, kind = "", inner = ""] = match;
  const isConic = kind.toLowerCase() === "conic";
  if (isConic) {
    return fail("conic-gradient has no WinUI meaning (WinUI has linear and radial gradient brushes)");
  }

  const args = splitCommas(inner);
  const parsed = kind.toLowerCase() === "linear" ? parseLinear(args) : parseRadial(args);
  if (isFailure(parsed)) {
    return parsed;
  }

  const gradient: Gradient = parsed.gradient;
  const isRepeating = prefix !== undefined;
  return isRepeating ? repeating(gradient) : {
    isValid: true,
    gradient
  } as const;
}
