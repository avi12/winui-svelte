import { requireFrameworkElement } from "#src/win2d/element/element-guard.js";
import { elementShadowOf } from "./element-shadow.ts";
import { joinShadowGroup } from "./shadow-receivers.ts";
import type { ShadowHost } from "#src/css/translate/shape/shadow/shadow-properties.js";

const APPLIES = "a Composition shadow and shadow receivers apply";

/** What the CSS runtime draws shadows with: Composition DropShadows, and ThemeShadow receivers by group. */
export const nativeShadowHost = {
  setLayers({ control, layers }) {
    const element = requireFrameworkElement({
      value: control,
      applies: APPLIES
    });
    elementShadowOf(element).setLayers(layers);
  },
  join({ control, name, role }) {
    const element = requireFrameworkElement({
      value: control,
      applies: APPLIES
    });
    return joinShadowGroup({
      element,
      name,
      role
    });
  }
} satisfies ShadowHost;
