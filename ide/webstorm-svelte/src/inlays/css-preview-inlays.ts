import { previewTables } from "winui-svelte-ide/previews/css-preview-tables.ts";
import { asStyleBlock, isStyleFile } from "winui-svelte-ide/css/style-file.ts";
import { cssPreviewsOf } from "winui-svelte-ide/previews/css-previews.ts";
import type { CssPreview } from "winui-svelte-ide/previews/css-previews.ts";

import { escapeHtml } from "#src/language/markdown-html.ts";
import { svgSize } from "#src/language/svg-size.ts";
import { assumedEnvironment, enabledCssFeatures } from "#src/settings/settings-values.ts";
import type { WinuiSettings } from "#src/settings/settings-schema.ts";

const HINT_HEIGHT = 16;
const HINT_FONT_SIZE = 11;
const HINT_CHARACTER_WIDTH = 6.6;
const HINT_PADDING = 6;
const FALLBACK_SIZE = 16;
const NAMESPACE = "http://www.w3.org/2000/svg";
const tables = previewTables();

function labelWidth(label: string) {
  return Math.ceil(label.length * HINT_CHARACTER_WIDTH + 2 * HINT_PADDING);
}

function labelSvg({ label, color }: { label: string; color: string }) {
  const width = labelWidth(label);
  return (
    `<svg xmlns="${NAMESPACE}" width="${width}" height="${HINT_HEIGHT}"><text x="${HINT_PADDING}" ` +
    `y="${HINT_HEIGHT / 2}" font-family="monospace" font-size="${HINT_FONT_SIZE}" fill="${color}" ` +
    `dominant-baseline="central">${escapeHtml(label)}</text></svg>`
  );
}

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
