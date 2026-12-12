import type { winuiResources } from "winui-svelte-ide/resources/resource-table.ts";

type Resource = ReturnType<typeof winuiResources>[number];

/**
 * How a resource reaches its color, as Markdown under the swatches: the chain of resources (alias, brush, color) and
 * the value it ends at, and whether the color is the system accent (shown with Windows' default) or an acrylic's
 * fallback.
 */
export function resourceChainMarkdown(resource: Resource) {
  const value = resource.dark ?? resource.light;
  const chain = resource.chain ?? [];
  const hasChain = chain.length > 1 && value !== undefined;
  const steps = hasChain ? [...chain.map(name => `\`${name}\``), `\`${value}\``].join(" → ") : undefined;
  const notes = [
    resource.isAccent === true ? "Follows the system accent color; shown with Windows' default blue" : undefined,
    resource.isAcrylic === true ? "An acrylic brush; shown with its fallback color" : undefined,
    resource.stops === undefined ? undefined : "A gradient brush; shown with its first stop"
  ];
  return [steps, ...notes].filter(line => line !== undefined).join("\n\n");
}
