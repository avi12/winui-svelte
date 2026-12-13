import raw from "../../../../web-types.json" with { type: "json" };
import { SymbolKind } from "winui-svelte-ide/symbol-docs/doc-shapes.ts";
import type { DocContext, SymbolDoc } from "winui-svelte-ide/symbol-docs/doc-shapes.ts";
import { learnLink, learnUrl } from "winui-svelte-ide/symbol-docs/learn-links.ts";
import { enumLearnLink } from "winui-svelte-ide/symbol-docs/script-docs.ts";
import { z } from "zod";

const valueSchema = z.object({
  name: z.string(),
  description: z.string().optional()
});
// The enum a prop takes: `["enum", { module, name: "TextReadingOrderName" }, "number"]`
const valueTypeSchema = z.object({ type: z.union([z.string(), z.array(z.unknown())]).optional() });
const typeReferenceSchema = z.object({ name: z.string() });
const NAME_SUFFIX = "Name";
const attributeSchema = z.object({
  name: z.string(),
  description: z.string().optional(),
  "doc-url": z.string().optional(),
  value: valueTypeSchema.optional(),
  values: z.array(valueSchema).optional()
});
const elementSchema = z.object({
  name: z.string(),
  description: z.string().optional(),
  "doc-url": z.string().optional(),
  attributes: z.array(attributeSchema).default([]),
  extends: z.string().optional()
});
const eventSchema = z.object({
  name: z.string(),
  description: z.string().optional(),
  "doc-url": z.string().optional()
});
const webTypesSchema = z.object({
  contributions: z.object({
    html: z.object({ elements: z.array(elementSchema) }),
    js: z.object({ events: z.array(eventSchema) }).optional()
  })
});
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

/** The web event a markup attribute names (`ondrop`), or undefined. */
export function webEventOf(attributeName: string) {
  return webTypesSchema.parse(raw).contributions.js?.events.find(event => `on${event.name}` === attributeName);
}

/** The element a tag names, or undefined. */
export function elementOf(tag: string) {
  return elementsByName().get(tag);
}

/** A component's prop, own or inherited, with the component that declares it. */
export function attributeOf({ tag, name }: { tag: string; name: string }) {
  const byName = elementsByName();
  let current = byName.get(tag);
  for (let depth = 0; current !== undefined && depth < MAX_INHERITANCE_DEPTH; depth++) {
    const found = current.attributes.find(attribute => attribute.name === name);
    if (found !== undefined) {
      return {
        ...found,
        owner: current.name
      };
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

// The name of the enum a prop's values come from, from the type its web-types entry names
function enumNameOf(attribute: Attribute) {
  const type = attribute.value?.type;
  const reference = (Array.isArray(type) ? type : []).map(each => typeReferenceSchema.safeParse(each)).find(parsed => parsed.success)?.data.name;
  return reference?.endsWith(NAME_SUFFIX) === true ? reference.slice(0, -NAME_SUFFIX.length) : reference;
}

/**
 * The Learn links of a component's prop, own or inherited: its property page, labelled `TextBlock.TextReadingOrder`,
 * and for an enum prop the enum's page, which each of its values links to.
 */
export function propLinks({ tag, name }: { tag: string; name: string }) {
  const attribute = attributeOf({
    tag,
    name
  });
  const link = learnLink(attribute?.["doc-url"]);
  const enumName = attribute === undefined ? undefined : enumNameOf(attribute);
  return {
    prop: link.url === undefined ? {} : {
      url: link.url,
      label: `${attribute?.owner ?? tag}.${name.charAt(0).toUpperCase()}${name.slice(1)}`
    },
    value: enumName === undefined ? {} : enumLearnLink(enumName)
  };
}

function attributeDoc({ tag, attribute }: { tag: string; attribute: Attribute }) {
  const links = propLinks({
    tag,
    name: attribute.name
  });
  return {
    kind: SymbolKind.MARKUP_ATTRIBUTE,
    name: attribute.name,
    parent: tag,
    description: attribute.description ?? `A prop of ${tag}.`,
    ...(attribute.values === undefined
      ? {}
      : {
          values: attribute.values.map(value => ({
            ...value,
            ...links.value
          }))
        }),
    ...links.prop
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
