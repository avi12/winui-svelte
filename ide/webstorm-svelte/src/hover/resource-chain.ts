import { resourceMarkdown } from "winui-svelte-ide/previews/preview.ts";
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

/** The same as plain text on one line per part, for a tooltip: the name, its light and dark values, the chain and the notes. */
export function resourceChainText(resource: Resource) {
  const steps = stepsOf(resource);
  const chain = steps.length === 0 ? [] : [steps.join(" → ")];
  return [
    `${resource.name}: light ${resource.light ?? "none"}, dark ${resource.dark ?? "none"}`,
    ...chain,
    ...notesOf(resource)
  ].join("\n");
}

/** The whole documentation of a resource as HTML, the same in its hover, its completion row and its gutter popup. */
export function resourceDocumentationHtml(resource: Resource) {
  return markdownToHtml([resourceMarkdown(resource), resourceChainMarkdown(resource)].filter(part => part !== "").join("\n\n"));
}
