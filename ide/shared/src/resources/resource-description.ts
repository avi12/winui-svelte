import type { winuiResources } from "./resource-table.ts";

type Resource = ReturnType<typeof winuiResources>[number];

const MIN_CHAIN_STEPS = 2;

function notesOf(resource: Resource) {
  return [
    resource.isAccent === true ? "Follows the system accent color; shown with Windows' default blue." : undefined,
    resource.isAcrylic === true ? "An acrylic brush; shown with its fallback color." : undefined,
    resource.stops === undefined ? undefined : "A gradient brush; shown with its first stop."
  ].filter(note => note !== undefined);
}

function chainSentence(resource: Resource) {
  const value = resource.dark ?? resource.light;
  const chain = resource.chain ?? [];
  const hasChain = chain.length >= MIN_CHAIN_STEPS && value !== undefined;
  return hasChain ? `Resolves ${[...chain, value].join(" → ")}.` : undefined;
}

/**
 * The description of a resource as plain text: its own sentence, the chain of resources (alias, brush, color) it
 * follows to its value, and whether that color is the system accent or an acrylic's fallback.
 */
export function resourceDescription(resource: Resource) {
  return [resource.description, chainSentence(resource), ...notesOf(resource)]
    .filter(part => part !== undefined && part !== "")
    .join(" ");
}
