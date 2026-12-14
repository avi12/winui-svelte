import { varValueHint } from "intellij-svelte/css/previews";
import { resourceMarkdown } from "winui-svelte-ide/previews/preview.ts";
import { resourceSyntaxOf } from "winui-svelte-ide/resources/resource-table.ts";
import type { winuiResources } from "winui-svelte-ide/resources/resource-table.ts";

import { markdownToHtml } from "#src/language/markdown-html.ts";

type Resource = ReturnType<typeof winuiResources>[number];

// The resources followed from this one to its color, and the color, when there is more than the resource itself
function stepsOf(resource: Resource) {
  const value = resource.dark ?? resource.light;
  const chain = resource.chain ?? [];
  const hasChain = chain.length > 1 && value !== undefined;
  return hasChain ? [...chain, value] : [];
}

function notesOf(resource: Resource) {
  return [
    resource.isAccent === true ? "Follows the system accent color; shown with Windows' default blue" : undefined,
    resource.isAcrylic === true ? "An acrylic brush; shown with its fallback color" : undefined,
    resource.stops === undefined ? undefined : "A gradient brush; shown with its first stop"
  ].filter(note => note !== undefined);
}

/**
 * How a resource reaches its color, as Markdown under the swatches: the chain of resources (alias, brush, color) and
 * the value it ends at, and whether the color is the system accent (shown with Windows' default) or an acrylic's
 * fallback.
 */
export function resourceChainMarkdown(resource: Resource) {
  const steps = stepsOf(resource).map(step => `\`${step}\``);
  const chain = steps.length === 0 ? [] : [steps.join(" → ")];
  return [...chain, ...notesOf(resource)].join("\n\n");
}

// The inline hint and the gutter already say a non-color resource's value, so its page does not repeat it
function withoutHintedValue(resource: Resource) {
  const hint = varValueHint({
    syntax: resourceSyntaxOf(resource),
    light: resource.light ?? resource.value,
    dark: resource.dark === resource.light ? undefined : resource.dark
  });
  if (hint === undefined) {
    return resource;
  }

  return {
    ...resource,
    value: undefined
  };
}

/** The whole documentation of a resource as HTML, the same in its hover and its custom property page. */
export function resourceDocumentationHtml(resource: Resource) {
  const parts = [resourceMarkdown(withoutHintedValue(resource)), resourceChainMarkdown(resource)];
  return markdownToHtml(parts.filter(part => part !== "").join("\n\n"));
}
