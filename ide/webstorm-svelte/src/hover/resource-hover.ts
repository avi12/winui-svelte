import { resourceMarkdown } from "winui-svelte-ide/previews/preview.ts";
import { referenceAt } from "winui-svelte-ide/resources/resource-reference.ts";
import { resourceOfProperty } from "winui-svelte-ide/resources/resource-table.ts";

import { resourceChainMarkdown } from "#src/hover/resource-chain.ts";
import { markdownToHtml } from "#src/language/markdown-html.ts";

/** The kind and the light and dark values of the WinUI resource a `var(--name)` names; an app's own property gets nothing. */
export function resourceHover({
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
  const resource = reference === undefined ? undefined : resourceOfProperty(reference.property);
  if (reference === undefined || resource === undefined) {
    return null;
  }

  return {
    start: reference.start,
    end: reference.end,
    html: markdownToHtml([resourceMarkdown(resource), resourceChainMarkdown(resource)].filter(part => part !== "").join("\n\n"))
  };
}
