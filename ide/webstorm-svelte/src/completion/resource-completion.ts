import { referenceAt } from "winui-svelte-ide/resources/resource-reference.ts";
import { winuiResources } from "winui-svelte-ide/resources/resource-table.ts";
import { resourceMarkdown } from "winui-svelte-ide/previews/preview.ts";

import { swatchSvg } from "#src/inlays/spot-svg.ts";
import { markdownToHtml } from "#src/language/markdown-html.ts";

const COLOR_KIND = "Color";

/**
 * The WinUI resources a `var(--` names, each with its kind and its light and dark values in the popup, a color with
 * a swatch of its dark value. Nothing outside a `var()`, or with the
 * resource hints off.
 */
export function resourceCompletion({
  text,
  offset,
  isEnabled
}: {
  text: string;
  offset: number;
  isEnabled: boolean;
}) {
  const reference = isEnabled
    ? referenceAt({
        text,
        offset
      })
    : undefined;
  if (reference === undefined) {
    return [];
  }

  return winuiResources().map(resource => {
    const swatch = resource.kind === COLOR_KIND ? (resource.dark ?? resource.light) : undefined;
    return {
      label: resource.property,
      detail: resource.kind,
      documentation: markdownToHtml(resourceMarkdown(resource)),
      ...(swatch === undefined
        ? {}
        : {
            image: {
              svg: swatchSvg(swatch)
            }
          }),
      insertText: resource.property,
      replaceStart: reference.start,
      replaceEnd: reference.end
    };
  });
}
