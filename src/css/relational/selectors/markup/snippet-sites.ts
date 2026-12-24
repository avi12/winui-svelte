import type { AST } from "svelte/compiler";

// Where a component puts the snippets it writes: a `{@render row()}` of its own,
// or a component it hands one to (`item={row}`), which renders it inside itself.

type ElementAttribute = AST.RegularElement["attributes"][number];

/** A snippet's markup, with the component it is written directly inside, if any. */
interface PendingSnippet<Holder> {
  readonly node: AST.SnippetBlock;
  readonly writtenIn: Holder | null;
}

/** The snippets of a component still to be read, and the elements each is put in, by its name. */
export function createSnippetSites<Holder>() {
  const pending: PendingSnippet<Holder>[] = [];
  const sites = new Map<string, Set<Holder | null>>();
  function note({ name, holder }: {
    name: string;
    holder: Holder | null;
  }) {
    sites.set(name, new Set([...sites.get(name) ?? [], holder]));
  }

  return {
    /** Keeps a snippet until every place that may render it was seen. */
    add(snippet: PendingSnippet<Holder>) {
      pending.push(snippet);
    },
    /** Notes a `{@render name()}` written inside `holder`. */
    rendered({ node, holder }: {
      node: AST.RenderTag;
      holder: Holder | null;
    }) {
      const call = node.expression.type === "ChainExpression" ? node.expression.expression : node.expression;
      const callee = call.type === "CallExpression" ? call.callee : null;
      if (callee?.type === "Identifier") {
        note({
          name: callee.name,
          holder
        });
      }
    },
    /** Notes the snippets a component is handed as props. */
    handed({ attributes, holder }: {
      attributes: readonly ElementAttribute[];
      holder: Holder;
    }) {
      for (const attribute of attributes) {
        const value = attribute.type === "Attribute" && typeof attribute.value === "object" ? [attribute.value].flat() : [];
        const [part] = value;
        const expression = part?.type === "ExpressionTag" ? part.expression : null;
        if (expression?.type === "Identifier") {
          note({
            name: expression.name,
            holder
          });
        }
      }
    },
    /** The next snippet with the one element that holds it wherever it is rendered; null when that is not one. */
    next() {
      const snippet = pending.shift();
      if (snippet === undefined) {
        return null;
      }

      const holders = [...sites.get(snippet.node.expression.name) ?? []];
      const [only = null] = holders;
      return {
        ...snippet,
        holder: snippet.writtenIn ?? (holders.length === 1 ? only : null)
      };
    }
  };
}
