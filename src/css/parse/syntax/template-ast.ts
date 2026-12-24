import { DerivedMap } from "#src/runtime/derived-map.js";
import { parse } from "svelte/compiler";
import type { AST } from "svelte/compiler";
import { acceptUsing } from "#src/vite/ecmascript/using-syntax.js";

// The checks and rewrites of one component each read its syntax tree: the last
// few trees are kept, so a source is parsed once between them.
const KEPT_TREES = 4;
const trees = new DerivedMap<string, AST.Root>();

/**
 * The syntax tree of a component. It is shared between callers, so none may
 * change it.
 *
 * @param source - The component's source.
 * @returns The tree, in Svelte's modern shape.
 * @throws {Error} Svelte's own, when the source does not parse.
 */
export function templateAst(source: string) {
  acceptUsing();
  const tree = trees.get(source) ?? parse(source, { modern: true });
  trees.delete(source);
  trees.set(source, tree);
  const [oldest] = trees.keys();
  const isOverfull = trees.size > KEPT_TREES && oldest !== undefined;
  if (isOverfull) {
    trees.delete(oldest);
  }

  return tree;
}
