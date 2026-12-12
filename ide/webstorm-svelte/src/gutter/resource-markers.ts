import { resourceChainText } from "#src/hover/resource-chain.ts";
import { colorResourcesIn, resourceSwatchSvg } from "#src/inlays/resource-inlays.ts";
import { firstPerLine } from "#src/gutter/gutter-lines.ts";

/**
 * A light and dark swatch in the gutter beside each line that uses a WinUI color, brush or alias through `var(--name)`,
 * with how it resolves in the tooltip; a line with several shows the first and says how many more. No picker: the value
 * is the library's, not the file's.
 */
export function resourceMarkers({ text, isEnabled }: { text: string; isEnabled: boolean }) {
  if (!isEnabled) {
    return [];
  }

  return firstPerLine({
    text,
    marks: colorResourcesIn(text)
  }).map(({ mark: { offset, resource }, more }) => ({
    offset,
    icon: {
      svg: resourceSwatchSvg(resource)
    },
    tooltip: more === 0 ? resourceChainText(resource) : `${resourceChainText(resource)}\n+${more} more on this line`
  }));
}
