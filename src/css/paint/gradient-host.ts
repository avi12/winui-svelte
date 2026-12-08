import { paintBackground } from "./background.ts";
import { resolveSized } from "#src/css/parse/gradient/resolve.js";
import { readSizedSpec } from "#src/css/parse/gradient/spec.js";
import { gradientXaml } from "#src/css/parse/gradient/xaml.js";
import type { GradientHost } from "#src/css/translate/paint/background-properties.js";
import { XAML_NAMESPACES } from "#src/css/translate/engine/cascade.js";
import { projectAs } from "#winui/lifetime";
import { XamlReader } from "#winui/microsoft/ui/xaml/markup/XamlReader";
import { Brush } from "#winui/microsoft/ui/xaml/media/Brush";

const XAML_ELEMENT_NAME = /^<\w+/u;

/** What draws the gradients that need the element's size. */
export const nativeGradientHost = {
  paintSized({ control, json }) {
    const spec = readSizedSpec(json);
    return paintBackground({
      control,
      paintingOf({ width, height }) {
        const xaml = gradientXaml(
                       resolveSized({
          spec,
          width,
          height
        })
                     );
        return {
          key: xaml,
          create: () => projectAs(XamlReader.load(xaml.replace(XAML_ELEMENT_NAME, `$& ${XAML_NAMESPACES}`)), Brush)
        };
      }
    });
  }
} satisfies GradientHost;
