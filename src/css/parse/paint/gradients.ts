import { parseConic } from "#src/css/parse/gradient/shapes/conic.js";
import { parseLinear } from "#src/css/parse/gradient/shapes/linear.js";
import { parseRadial } from "#src/css/parse/gradient/shapes/radial.js";
import { repeating, withinSpan } from "#src/css/parse/gradient/repeat.js";
import { sizeFree } from "#src/css/parse/gradient/resolve.js";
import { fail, GradientSpecKind, isFailure } from "#src/css/parse/gradient/shared.js";
import type { Gradient } from "#src/css/parse/gradient/shared.js";
import type { SizedSpec } from "#src/css/parse/gradient/spec.js";
import { splitCommas } from "#src/css/parse/math/values.js";

export type { Gradient };

const COLOR_SPACE = /(?:^|\s)in\s/iu;
const GRADIENT_FUNCTION = /^(repeating-)?(linear|radial|conic)-gradient\((.*)\)$/isu;

// A px gradient that looks the same at every size is a brush already.
function settled(spec: SizedSpec) {
  const gradient: Gradient = {
    kind: GradientSpecKind.SIZED,
    spec,
    warnings: []
  };
  return sizeFree(spec) ?? {
    isValid: true,
    gradient
  } as const;
}

/**
 * Reads `linear-gradient()`, `radial-gradient()`, `conic-gradient()` or their repeating forms into a WinUI brush's
 * terms. Directions, angles, positions and stops come out as fractions of
 * the bounding box, which is how a WinUI gradient brush maps by default, and a
 * gradient with a px in it as a spec that waits for the element's size. What a
 * brush cannot keep exactly is in `warnings`. A color space and a color hint are
 * worked out before, by `settleGradients`; one that is left is a `reason`.
 */
export function parseGradient(text: string) {
  const match = GRADIENT_FUNCTION.exec(text.trim());
  const isMatchMissing = match === null;
  if (isMatchMissing) {
    return fail(`expected linear-gradient(), radial-gradient() or conic-gradient(), found "${text}"`);
  }

  const [, prefix, kind = "", inner = ""] = match;
  const args = splitCommas(inner);
  const hasColorSpace = COLOR_SPACE.test(args[0] ?? "");
  if (hasColorSpace) {
    return fail(`a color space ("${args[0] ?? ""}") is worked out by the build, which needs a space CSS names and colors it knows: write them so, in a <style>`);
  }

  const isRepeating = prefix !== undefined;
  const isConic = kind.toLowerCase() === "conic";
  if (isConic) {
    return parseConic({
      args,
      isRepeating
    });
  }

  const parsed = kind.toLowerCase() === "linear" ? parseLinear(args) : parseRadial(args);
  if (isFailure(parsed)) {
    return parsed;
  }

  const { gradient } = parsed;
  const isSized = gradient.kind === GradientSpecKind.SIZED;
  if (isSized) {
    return settled({
      ...gradient.spec,
      isRepeating
    });
  }

  return isRepeating ? repeating(gradient) : {
    isValid: true,
    gradient: withinSpan(gradient)
  } as const;
}
