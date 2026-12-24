import type { PropertyGroup } from "#src/css/translate/engine/property-kit.js";
import { PaintTarget } from "#src/css/parse/gradient/targets.js";

// What paints a conic `background-image`: apart from the gradient group, which
// reads it, so that only a sheet with a conic gradient carries the painter.

/** What paints a conic gradient. */
export interface ConicHost {
  /** Paints the conic gradient of `json` now and on every resize; returns what takes it off. */
  paintConic(input: {
    control: object;
    json: string;
  }): () => void;
}

/** The group that applies a conic gradient's write. Its member is no property, only its name: the gradient group reads the declaration. */
export function conicGradientGroups(host: ConicHost) {
  return [{
    members: [PaintTarget.CONIC_GRADIENT],
    lower: () => [],
    writes: {
      [PaintTarget.CONIC_GRADIENT]({ control, value }) {
        return host.paintConic({
          control,
          json: value
        });
      }
    }
  }] satisfies PropertyGroup[];
}
