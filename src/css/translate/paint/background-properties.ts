import type { PropertyGroup } from "#src/css/translate/engine/property-kit.js";
import { BackgroundLonghand, writtenImages } from "#src/css/parse/background/background-layers.js";
import { PaintTarget } from "#src/css/parse/gradient/targets.js";
import { parseGradient } from "#src/css/parse/paint/gradients.js";
import { gradientOutputs, isPlainGradient } from "./background/background-image.ts";

/** What paints a Background from the element's size: the window's is `winui-svelte/css/gradients`'s; the build needs none. */
export interface GradientHost {
  /** Paints the sized gradient of `json` now and on every resize; returns what takes it off. */
  paintSized(input: {
    control: object;
    json: string;
  }): () => void;
}

/**
 * `background-image` with one gradient over the whole element: linear, radial
 * or conic, repeating or not, set as the Background brush (the Foreground of a
 * text with `background-clip: text`), or painted on the element when a px in it
 * or a conic gradient needs its size. Every other image is the background
 * group's (`background/background-group.ts`).
 */
function backgroundImage(host: GradientHost | undefined) {
  return {
    members: [BackgroundLonghand.IMAGE],
    lower(input) {
      if (!isPlainGradient(input.computed)) {
        return [];
      }

      const reader = input.reading(BackgroundLonghand.IMAGE);
      const [image = ""] = writtenImages(reader.declaration.value);
      const result = parseGradient(image);
      if (!result.isValid) {
        reader.error(`${BackgroundLonghand.IMAGE}: ${result.reason}`);
        return [];
      }

      return gradientOutputs({
        gradient: result.gradient,
        input,
        reader
      });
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
