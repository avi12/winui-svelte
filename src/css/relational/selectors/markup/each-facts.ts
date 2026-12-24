import type { AST } from "svelte/compiler";

// An `{#each}` as the selectors inside it see it: the index an item has, which
// the build names when the markup does not, and how many items there are.

const INDEX_PREFIX = "winuiIndex";
// What is cheap to read again for each item: a name, or members of one.
const CHEAP: ReadonlySet<string> = new Set(["Identifier", "MemberExpression"]);

/** What a position inside an `{#each}` is worked out from. */
export interface EachFacts {
  /** The name of the item's index, from 0. */
  readonly index: string;
  /** Where the index is written when the markup names none, or null when it does. */
  readonly indexAt: number | null;
  /** The number of items as an expression, or null for a list that is made anew each time it is read. */
  readonly length: string | null;
}

function rangeOf(node: object) {
  const start = "start" in node ? node.start : null;
  const end = "end" in node ? node.end : null;
  const isRanged = typeof start === "number" && typeof end === "number";
  return isRanged ? {
    start,
    end
  } : null;
}

/** Reads an `{#each}`; null when its header cannot be read. */
export function eachFacts({ node, source }: {
  node: AST.EachBlock;
  source: string;
}) {
  const list = rangeOf(node.expression);
  const context = node.context === null ? list : rangeOf(node.context);
  const isUnreadable = list === null || context === null;
  if (isUnreadable) {
    return null;
  }

  const text = source.slice(list.start, list.end);
  const isNamed = node.index !== undefined;
  return {
    index: node.index ?? `${INDEX_PREFIX}${node.start}`,
    indexAt: isNamed ? null : context.end,
    length: CHEAP.has(node.expression.type) ? `((items) => items?.length ?? items?.size ?? 0)(${text})` : null
  } satisfies EachFacts;
}
