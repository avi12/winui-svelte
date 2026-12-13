import { controlDocUrl } from "winui-svelte-ide/symbol-docs/web-types-docs.ts";
import { valueKindOf } from "winui-svelte-ide/previews/value-kinds/value-kind-table.ts";
import { z } from "zod";

import webTypes from "../../../../web-types.json" with { type: "json" };

const ELEMENTS_PREFIX = "/html/elements/";
const elementSchema = z.object({
  name: z.string(),
  extends: z.string().optional(),
  "doc-url": z.string().optional(),
  attributes: z
    .array(
      z.object({
        name: z.string(),
        value: z.object({ type: z.unknown().optional() }).optional(),
        values: z.array(z.object({ name: z.string() })).optional()
      })
    )
    .optional()
});
const schema = z.object({ contributions: z.object({ html: z.object({ elements: z.array(elementSchema) }) }) });

let elements: Map<string, z.infer<typeof elementSchema>> | undefined;

function elementsByName() {
  elements ??= new Map(schema.parse(webTypes).contributions.html.elements.map(element => [element.name, element]));
  return elements;
}

function pascalOf(tag: string) {
  return tag
    .split("-")
    .map(part => part.charAt(0).toUpperCase() + part.slice(1))
    .join("");
}

/** The component a tag names: `text-block` and `TextBlock` are both `TextBlock`. */
export function componentNameOf(tag: string) {
  return tag.includes("-") ? pascalOf(tag) : tag;
}

function attributeOf({ tag, attribute }: { tag: string; attribute: string }) {
  const known = elementsByName();
  let current = known.get(componentNameOf(tag));
  const seen = new Set<string>();
  while (current !== undefined && !seen.has(current.name)) {
    seen.add(current.name);
    const found = current.attributes?.find(candidate => candidate.name === attribute);
    if (found !== undefined) {
      return found;
    }

    current = current.extends?.startsWith(ELEMENTS_PREFIX) === true ? known.get(current.extends.slice(ELEMENTS_PREFIX.length)) : undefined;
  }

  return undefined;
}

/**
 * What the value of a prop looks like (a thickness, a corner radius, an alignment, a picture and so on), from the type
 * the library gives the prop in `web-types.json`, through the elements it inherits from; `NONE` when the prop is not
 * one of the library's or has nothing to draw.
 */
export function attributeKindOf({ tag, attribute }: { tag: string; attribute: string }) {
  return valueKindOf(
           attributeOf({
     tag,
     attribute 
  })?.value?.type
         );
}

/** The words a prop of an enum type takes (`Left`, `Center`), in the library's order; none for any other prop. */
export function attributeWordsOf({ tag, attribute }: { tag: string; attribute: string }) {
  return attributeOf({
     tag,
     attribute 
  })?.values?.map(({ name }) => name) ?? [];
}

/** The Learn page of the element a tag is, from the library's `web-types.json`; none for a tag that is not one of its own. */
export function elementDocOf(tag: string) {
  const name = componentNameOf(tag);
  const url = controlDocUrl(name);
  return url === undefined ? undefined : {
     label: name,
     url
  };
}
