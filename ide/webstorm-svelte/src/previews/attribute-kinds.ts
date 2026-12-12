import { ValueKind, valueKindOf } from "winui-svelte-ide/previews/value-kinds/value-kind-table.ts";
import { z } from "zod";

import webTypes from "../../../../web-types.json" with { type: "json" };

const ELEMENTS_PREFIX = "/html/elements/";
const elementSchema = z.object({
  name: z.string(),
  extends: z.string().optional(),
  attributes: z.array(
                z.object({
     name: z.string(),
     value: z.object({ type: z.unknown().optional() }).optional() 
  })
              ).optional()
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

/**
 * What the value of a prop looks like (a thickness, a corner radius, an alignment, a picture and so on), from the type
 * the library gives the prop in `web-types.json`, through the elements it inherits from; `NONE` when the prop is not
 * one of the library's or has nothing to draw.
 */
export function attributeKindOf({ tag, attribute }: { tag: string; attribute: string }) {
  const known = elementsByName();
  let current = known.get(tag.includes("-") ? pascalOf(tag) : tag);
  const seen = new Set<string>();
  while (current !== undefined && !seen.has(current.name)) {
    seen.add(current.name);
    const found = current.attributes?.find(candidate => candidate.name === attribute);
    if (found !== undefined) {
      return valueKindOf(found.value?.type);
    }

    current = current.extends?.startsWith(ELEMENTS_PREFIX) === true ? known.get(current.extends.slice(ELEMENTS_PREFIX.length)) : undefined;
  }

  return ValueKind.NONE;
}
