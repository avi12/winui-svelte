import { templateAst } from "#src/css/parse/syntax/template-ast.js";
import type { ComponentSite } from "#src/dev/component-swap/site-map.js";
import { COMPONENT_SITES } from "#src/dev/component-swap/slot.js";
import { fingerprint, isSyntaxNode, nodesOf } from "#src/vite/hot-swap/syntax.js";

// The tags Svelte mounts a component for.
const COMPONENT_NODES = new Set(["Component", "SvelteComponent", "SvelteSelf"]);
// The name a hot component is exported by, after Svelte wrapped it.
const HOT_EXPORT = /^export default ([\w$]+);$/mu;

function openingEnd(node: object) {
  const fragment: unknown = "fragment" in node ? node.fragment : undefined;
  const nodes: unknown = typeof fragment === "object" && fragment !== null && "nodes" in fragment ? fragment.nodes : undefined;
  const first: unknown = Array.isArray(nodes) ? nodes[0] : undefined;
  return isSyntaxNode(first) ? first.start : undefined;
}

/**
 * The components a template writes, in written order, each where Svelte says
 * it is while it renders (lines from 1, columns from 0).
 *
 * @param markup - The component's source, as it is compiled.
 */
export function componentSites(markup: string) {
  const { fragment } = templateAst(markup);
  const written = isSyntaxNode(fragment) ? nodesOf(fragment).filter(node => COMPONENT_NODES.has(node.type)) : [];
  return written.sort((first, second) => first.start - second.start).map(node => {
    const before = markup.slice(0, node.start);
    const site: ComponentSite = [
      before.split("\n").length,
      node.start - before.lastIndexOf("\n") - 1,
      typeof node.name === "string" ? node.name : node.type,
      fingerprint(markup.slice(node.start, openingEnd(node) ?? node.end).trim()),
      fingerprint(markup.slice(node.start, node.end))
    ];
    return site;
  });
}

/**
 * Gives a compiled component the list of the components it writes, by which
 * a hot update finds each one's state again (`component-swap/records.ts`).
 *
 * @param options - The component's source, and what it compiled to.
 * @returns The module; unchanged when it was compiled without hot updates.
 */
export function withComponentSites({ markup, code }: {
  readonly markup: string;
  readonly code: string;
}) {
  const name = HOT_EXPORT.exec(code)?.[1];
  if (name === undefined) {
    return code;
  }

  // The wrapper stays through every version; what it wraps is this one
  const component = `(${name}[$.HMR]?.fn ?? ${name})`;
  return `${code}\n${component}[Symbol.for(${JSON.stringify(COMPONENT_SITES)})] = ${JSON.stringify(componentSites(markup))};\n`;
}
