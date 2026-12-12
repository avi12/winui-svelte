import raw from "../../../../web-types.json" with { type: "json" };
import { SymbolKind } from "winui-svelte-ide/symbol-docs/doc-shapes.ts";
import type { DocContext, SymbolDoc } from "winui-svelte-ide/symbol-docs/doc-shapes.ts";
import { learnLink, learnUrl } from "winui-svelte-ide/symbol-docs/learn-links.ts";
import { z } from "zod";

const valueSchema = z.object({
  name: z.string(),
  description: z.string().optional()
});
const attributeSchema = z.object({
  name: z.string(),
  description: z.string().optional(),
  "doc-url": z.string().optional(),
  values: z.array(valueSchema).optional()
});
const elementSchema = z.object({
  name: z.string(),
  description: z.string().optional(),
  "doc-url": z.string().optional(),
  attributes: z.array(attributeSchema).default([]),
  extends: z.string().optional()
});
const webTypesSchema = z.object({ contributions: z.object({ html: z.object({ elements: z.array(elementSchema) }) }) });
type Element = z.infer<typeof elementSchema>;
type Attribute = z.infer<typeof attributeSchema>;

const MAX_INHERITANCE_DEPTH = 12;
let elements: Map<string, Element> | undefined;

function elementsByName() {
  elements ??= new Map(webTypesSchema.parse(raw).contributions.html.elements.map(element => [element.name, element]));
  return elements;
}

// `/html/elements/ButtonBase` names the element it extends: the part after the last slash
function parentName(element: Element) {
  return element.extends?.split("/").at(-1);
}

function attributeOf({ tag, name }: { tag: string; name: string }) {
  const byName = elementsByName();
  let current = byName.get(tag);
  for (let depth = 0; current !== undefined && depth < MAX_INHERITANCE_DEPTH; depth++) {
    const found = current.attributes.find(attribute => attribute.name === name);
    if (found !== undefined) {
      return found;
    }

    const next = parentName(current);
    current = next === undefined ? undefined : byName.get(next);
  }

  return undefined;
}

/** The Learn page of a component, by its name: what a style key for that control links to. */
export function controlDocUrl(name: string) {
  return learnUrl(elementsByName().get(name)?.["doc-url"]);
}

function attributeDoc({ tag, attribute }: { tag: string; attribute: Attribute }) {
  return {
    kind: SymbolKind.MARKUP_ATTRIBUTE,
    name: attribute.name,
    parent: tag,
    description: attribute.description ?? `A prop of ${tag}.`,
    ...(attribute.values === undefined ? {} : { values: attribute.values }),
    ...learnLink(attribute["doc-url"])
  } satisfies SymbolDoc;
}

/**
 * The enum props of a component, with what each value means: the part the TypeScript hover of the component cannot
 * show (it names the type and keeps the description and link of the prop itself). A prop, own or inherited from the
 * classes the component extends, without values is left to it. Too many to list, so asked for the one under the pointer.
 */
export function componentPropResolver({ kind, name, parent, owner }: DocContext) {
  const tag = owner ?? parent;
  const isProp = kind === SymbolKind.MARKUP_ATTRIBUTE && tag !== undefined;
  if (!isProp) {
    return undefined;
  }

  const attribute = attributeOf({
    tag,
    name
  });
  return attribute?.values === undefined
    ? undefined
    : attributeDoc({
        tag,
        attribute
      });
}
