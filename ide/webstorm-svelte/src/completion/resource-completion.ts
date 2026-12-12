import { referenceAt } from "winui-svelte-ide/resources/resource-reference.ts";
import { winuiResources } from "winui-svelte-ide/resources/resource-table.ts";
import { resourceMarkdown } from "winui-svelte-ide/previews/preview.ts";

import { resourceChainMarkdown } from "#src/hover/resource-chain.ts";
import { resourceSwatchSvg } from "#src/gutter/resource-swatch.ts";
import { markdownToHtml } from "#src/language/markdown-html.ts";

/**
 * The WinUI resources a `var(--` names, each with its kind and its light and dark values in the popup, a color, brush
 * or alias with a swatch of its light and dark values. Nothing outside a `var()`, or with the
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
    const hasSwatch = resource.light !== undefined || resource.dark !== undefined;
    return {
      label: resource.property,
      detail: resource.kind,
      documentation: markdownToHtml([resourceMarkdown(resource), resourceChainMarkdown(resource)].filter(part => part !== "").join("\n\n")),
      ...(hasSwatch
        ? {
            image: {
              svg: resourceSwatchSvg(resource)
            }
          }
        : {}),
      insertText: resource.property,
      replaceStart: reference.start,
      replaceEnd: reference.end
    };
  });
}
