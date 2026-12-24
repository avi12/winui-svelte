import type { AST } from "svelte/compiler";
import { type PackageComponents, packageComponentsOf, packageTagOf } from "./package-components.ts";

// What a component instance is written as for Svelte's matcher, which reads
// elements only: the WinUI element it writes when the style names that type,
// with the attributes the style names, and else an element no selector names.

const STAND_IN = "winui-instance";
// Svelte takes these for HTML's own, which may stand only in certain places.
const HTML_ONLY: ReadonlySet<string> = new Set(["frame"]);
const PLAIN_NAME = /^[a-z][\w-]*$/iu;

type InstanceAttribute = AST.Component["attributes"][number];

/** What a component's style names, and the components it imports from the package. */
export interface StandInFacts {
  readonly css: string;
  readonly components: PackageComponents;
  /** The names of the snippets it writes. */
  readonly snippets: ReadonlySet<string>;
}

// The snippets a component writes, wherever they are.
function snippetNames(root: AST.Root) {
  const names = new Set<string>();
  const pending: unknown[] = [root.fragment];
  for (const node of pending) {
    const isNode = typeof node === "object" && node !== null;
    if (!isNode) {
      continue;
    }

    const isSnippet = "type" in node && node.type === "SnippetBlock";
    const name = isSnippet && "expression" in node ? node.expression : null;
    if (typeof name === "object" && name !== null && "name" in name) {
      names.add(String(name.name));
    }

    pending.push(...Object.values(node));
  }

  return names;
}

/** Reads what the stand-ins of a component depend on. */
export function standInFacts(root: AST.Root) {
  return {
    css: root.css?.content.styles.toLowerCase() ?? "",
    components: packageComponentsOf(root),
    snippets: snippetNames(root)
  } satisfies StandInFacts;
}

function isNamed({ css, name }: {
  css: string;
  name: string;
}) {
  return new RegExp(String.raw`(?<![\w.#-])${RegExp.escape(name.toLowerCase())}(?![\w-])`, "u").test(css);
}

/** The element an instance is written as. */
export function standInName({ name, facts: { css, components } }: {
  name: string;
  facts: StandInFacts;
}) {
  const tag = packageTagOf({
    name: name.toLowerCase(),
    components
  });
  const isUsable = tag !== null && !HTML_ONLY.has(tag) && isNamed({
    css,
    name: tag
  });
  return isUsable ? tag : STAND_IN;
}

/** Whether an attribute of an instance is one an attribute selector or an id of the style may ask for. */
export function isSelectable({ attribute, facts: { css } }: {
  attribute: InstanceAttribute;
  facts: StandInFacts;
}) {
  const isText = attribute.type === "Attribute" && PLAIN_NAME.test(attribute.name) && (
    attribute.value === true || [attribute.value].flat().every(part => part.type === "Text")
  );
  const isAsked = css.includes("[") || css.includes("#");
  return isText && isAsked && (attribute.name === "id" || isNamed({
    css,
    name: attribute.name
  }));
}

/** What renders, inside an instance's stand-in, the component's own snippets the instance is handed (`item={row}`). */
export function handedSnippets({ attributes, facts: { snippets } }: {
  attributes: readonly InstanceAttribute[];
  facts: StandInFacts;
}) {
  return attributes.flatMap(attribute => {
    const value = attribute.type === "Attribute" ? attribute.value : null;
    const isExpression = typeof value === "object" && value !== null && "expression" in value;
    const expression = isExpression ? value.expression : null;
    const name = expression?.type === "Identifier" ? expression.name : "";
    return snippets.has(name) ? [`{@render ${name}()}`] : [];
  }).join("");
}
