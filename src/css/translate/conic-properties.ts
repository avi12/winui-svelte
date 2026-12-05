import type { PropertyGroup } from "./property-kit.ts";
import { PaintTarget } from "#src/css/parse/gradient/targets.js";

// What paints a conic `background-image`: apart from the gradient group, which
// reads it, so that only a sheet with a conic gradient carries the painter.

/** What paints a conic gradient: the window's is `winui-svelte/css/conic-gradient`'s; the build needs none. */
export interface ConicHost {
  /** Paints the conic gradient of `json` now and on every resize; returns what takes it off. */
  paintConic(input: {
    control: object;
    json: string;
  }): () => void;
}

/** The group that applies a conic gradient's write. Its member is no CSS name, so no declaration reaches it. */
export function conicGradientGroups(host?: ConicHost) {
  return [{
    members: ["background-image:conic"],
    lower: () => [],
    writes: {
      [PaintTarget.CONIC_GRADIENT]({ control, value }) {
        return host?.paintConic({
          control,
          json: value
        }) ?? null;
      }
    }
  }] satisfies PropertyGroup[];
}
