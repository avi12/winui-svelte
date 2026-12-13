import { resourceChainText, resourceDocumentationHtml } from "#src/hover/resource-chain.ts";
import { drawnResourcesIn } from "winui-svelte-ide/resources/resource-swatch.ts";
import { firstPerLine } from "#src/gutter/gutter-lines.ts";

/**
 * The picture of a WinUI resource (a color over a checker, a corner radius, a thickness) in the gutter beside each line that uses one through `var(--name)`,
 * with how it resolves in the tooltip and its documentation, Learn links included, in the popup a click opens; a line with several shows the first and says how many more. No picker: the value
 * is the library's, not the file's.
 */
export function resourceMarkers({ text, isEnabled }: { text: string; isEnabled: boolean }) {
  if (!isEnabled) {
    return [];
  }

  return firstPerLine({
    text,
    marks: drawnResourcesIn(text)
  }).map(({ mark: { offset, resource, svg }, more }) => ({
    offset,
    icon: {
      svg
    },
    popup: resourceDocumentationHtml(resource),
    tooltip: more === 0 ? resourceChainText(resource) : `${resourceChainText(resource)}\n+${more} more on this line`
  }));
}
