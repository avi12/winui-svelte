import { requireFrameworkElement } from "#src/win2d/element/element-guard.js";
import { elementVisualOf } from "#src/win2d/element/element-visual.js";
import type { VisualHost } from "#src/css/translate/paint/visual-effect-properties.js";

const APPLIES = "filter, mix-blend-mode, mask and clip-path apply";

/**
 * What the CSS runtime draws effects and clips with: Composition visuals and
 * Win2D effects, through `elementVisualOf`.
 */
export const nativeVisualHost = {
  setEffects({ control, effects }) {
    const element = requireFrameworkElement({
      value: control,
      applies: APPLIES
    });
    elementVisualOf(element).setEffects(effects);
  },
  setClip({ control, shape }) {
    const element = requireFrameworkElement({
      value: control,
      applies: APPLIES
    });
    elementVisualOf(element).setClip(shape);
  }
} satisfies VisualHost;
