import { previewTables } from "winui-svelte-ide/previews/css-preview-tables.ts";
import { asStyleBlock, isStyleFile } from "winui-svelte-ide/css/style-file.ts";
import { HINT_HEIGHT, labelSvg, labelWidth } from "winui-svelte-ide/previews/inline-svg.ts";
import { cssPreviewsOf } from "winui-svelte-ide/previews/css-previews.ts";
import type { CssPreview } from "winui-svelte-ide/previews/css-previews.ts";

import { svgSize } from "#src/language/svg-size.ts";
import { assumedEnvironment, enabledCssFeatures } from "#src/settings/settings-values.ts";
import type { WinuiSettings } from "#src/settings/settings-schema.ts";

const FALLBACK_SIZE = 16;
const tables = previewTables();

function inlaysOf({ preview, foreground }: { preview: CssPreview; foreground: string }) {
  const { inline, hint } = preview;
  const drawn =
    inline === undefined
      ? []
      : [
          {
            offset: inline.offset,
            image: {
              svg: inline.svg
            },
            ...(svgSize(inline.svg) ?? {
              width: FALLBACK_SIZE,
              height: FALLBACK_SIZE
            })
          }
        ];
  const labelled =
    hint === undefined
      ? []
      : [
          {
            offset: hint.offset,
            image: {
              svg: labelSvg({
                label: hint.label,
                color: foreground
              })
            },
            width: labelWidth(hint.label),
            height: HINT_HEIGHT,
            tooltip: hint.label
          }
        ];
  return [...drawn, ...labelled];
}

/** The gradient bars and easing curves, and the contrast ratios and `@media` answers, drawn into the lines. */
export function cssPreviewInlays({
  text,
  path,
  settings,
  foreground
}: {
  text: string;
  path?: string;
  settings: WinuiSettings;
  foreground: string;
}) {
  const isSheet = path !== undefined && isStyleFile(path);
  const block = isSheet ? asStyleBlock(text) : undefined;
  const previews = cssPreviewsOf({
    text: block?.text ?? text,
    features: enabledCssFeatures(settings),
    environment: assumedEnvironment(settings),
    tables,
    foreground
  });
  const shift = block?.shift ?? 0;
  return previews
    .flatMap(preview =>
      inlaysOf({
        preview,
        foreground
      })
    )
    .map(inlay => ({
      ...inlay,
      offset: inlay.offset - shift
    }));
}
