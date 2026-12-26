import type { SwappingModuleRunner } from "#src/vite/hot-swap/swapping-runner.js";

// A stack frame in a Svelte component: the file, before its line and column.
const COMPONENT_EXTENSION = ".svelte";
const COMPONENT_FRAME = /(?<file>[A-Za-z]:\/[^\s():]+\.svelte):\d+:\d+/gu;

/**
 * The urls of the loaded components an error's stack runs through, and of
 * their parents: a component that threw while it rendered is torn out of its
 * parent, so the parents render again too, which makes it anew.
 */
export function componentsThrough({ error, modules }: {
  readonly error: Error;
  readonly modules: Pick<SwappingModuleRunner["evaluatedModules"], "getModuleById" | "getModulesByFile">;
}) {
  const files = new Set([...(error.stack ?? "").matchAll(COMPONENT_FRAME)].map(match => match.groups?.["file"] ?? ""));
  return [...files].flatMap(file => [...modules.getModulesByFile(file) ?? []]).flatMap(node => {
    const parents = [...node.importers].flatMap(id => modules.getModuleById(id) ?? []).filter(parent => parent.file.endsWith(COMPONENT_EXTENSION));
    return [node, ...parents].map(({ url }) => url);
  });
}
