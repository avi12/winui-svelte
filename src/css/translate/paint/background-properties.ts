import { GradientSpecKind } from "#src/css/parse/gradient/shared.js";
import { OUTPUT_CONTENT, OUTPUT_WRITE, type PropertyGroup } from "#src/css/translate/engine/property-kit.js";
import { PaintTarget } from "#src/css/parse/gradient/targets.js";
import { gradientXaml } from "#src/css/parse/gradient/xaml.js";
import { parseGradient } from "#src/css/parse/paint/gradients.js";
import { splitCommas } from "#src/css/parse/math/values.js";

const MEMBER = "background-image";

/** What paints a Background from the element's size: the window's is `winui-svelte/css/gradients`'s; the build needs none. */
export interface GradientHost {
  /** Paints the sized gradient of `json` now and on every resize; returns what takes it off. */
  paintSized(input: {
    control: object;
    json: string;
  }): () => void;
}

/**
 * `background-image`: one linear, radial or conic gradient, repeating or not, set as
 * the Background brush, or painted on the element when px stops or a conic gradient need its size. `none` sets nothing. A WinUI Background is one brush,
 * so a gradient replaces `background-color` where both are written.
 */
function backgroundImage(host: GradientHost | undefined) {
  return {
    members: [MEMBER],
    lower(input) {
      const reader = input.reading(MEMBER);
      const isLayered = splitCommas(reader.declaration.value).length > 1;
      if (isLayered) {
        reader.error(`${MEMBER}: several images have no WinUI meaning (a Background is one brush)`);
        return [];
      }

      const word = reader.single();
      const isNone = word === null || word.toLowerCase() === "none";
      if (isNone) {
        return [];
      }

      const result = parseGradient(word);
      if (!result.isValid) {
        reader.error(`${MEMBER}: ${result.reason}`);
        return [];
      }

      for (const warning of result.gradient.warnings) {
        reader.warn(`${MEMBER}: ${warning}`);
      }

      const hasColor = input.computed.has("background-color");
      if (hasColor) {
        reader.warn("background-color ignored (a WinUI Background is one brush, and the gradient replaces it)");
      }

      const { gradient } = result;
      const isPainted = gradient.kind === GradientSpecKind.SIZED || gradient.kind === GradientSpecKind.CONIC;
      return [isPainted ? {
        kind: OUTPUT_WRITE,
        target: gradient.kind === GradientSpecKind.CONIC ? PaintTarget.CONIC_GRADIENT : PaintTarget.SIZED_GRADIENT,
        value: JSON.stringify(gradient.spec)
      } as const : {
        kind: OUTPUT_CONTENT,
        property: "Background",
        xaml: gradientXaml(gradient)
      } as const];
    },
    writes: {
      [PaintTarget.SIZED_GRADIENT]({ control, value }) {
        return host?.paintSized({
          control,
          json: value
        }) ?? null;
      }
    }
  } satisfies PropertyGroup;
}

/**
 * The property groups of a gradient background. Apart from the built-in
 * groups, since the parser for them is a tenth of what a window's bundle
 * carries: a sheet that uses one registers them (`registerPropertyGroups`).
 */
export function gradientGroups(host?: GradientHost) {
  return [backgroundImage(host)];
}
