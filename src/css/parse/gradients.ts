import { parseLinear } from "./gradient/linear.ts";
import { parseRadial } from "./gradient/radial.ts";
import { fail } from "./gradient/shared.ts";
import { splitCommas } from "./values.ts";

export type { Gradient } from "./gradient/shared.ts";

const GRADIENT_FUNCTION = /^(repeating-)?(linear|radial|conic)-gradient\((.*)\)$/isu;

/**
 * Reads `linear-gradient()` or `radial-gradient()` into a WinUI brush's
 * terms. Directions, angles, positions and stops come out as fractions of
 * the bounding box, which is how a WinUI gradient brush maps by default; what
 * that cannot keep exactly is in `warnings`, and what it cannot express at all
 * (a length, a repeating or conic gradient, `var()`) is the `reason`.
 */
export function parseGradient(text: string) {
  const match = GRADIENT_FUNCTION.exec(text.trim());
  const isMatchMissing = match === null;
  if (isMatchMissing) {
    return fail(`expected linear-gradient() or radial-gradient(), found "${text}" (an image cannot be a Background in a Style; use an Image element)`);
  }

  const [, repeating, kind = "", inner = ""] = match;
  const isRepeating = repeating !== undefined;
  if (isRepeating) {
    return fail(`repeating-${kind}-gradient has no WinUI meaning (write out the stops)`);
  }

  const isConic = kind.toLowerCase() === "conic";
  if (isConic) {
    return fail("conic-gradient has no WinUI meaning (WinUI has linear and radial gradient brushes)");
  }

  const args = splitCommas(inner);
  return kind.toLowerCase() === "linear" ? parseLinear(args) : parseRadial(args);
}
