import { valueKindOf } from "winui-svelte-ide/previews/value-kinds/value-kind-table.ts";
import { attributeOf } from "winui-svelte-ide/symbol-docs/web-types-docs.ts";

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

/**
 * What the value of a prop looks like (a thickness, a corner radius, an alignment, a picture and so on), from the type
 * the library gives the prop in `web-types.json`, through the elements it inherits from; `NONE` when the prop is not
 * one of the library's or has nothing to draw.
 */
export function attributeKindOf({ tag, attribute }: { tag: string; attribute: string }) {
  return valueKindOf(
           attributeOf({
    tag: componentNameOf(tag),
    name: attribute
  })?.value?.type
         );
}

/** The values an enum prop takes, each with what it means. */
export function attributeValuesOf({ tag, attribute }: { tag: string; attribute: string }) {
  return attributeOf({
    tag: componentNameOf(tag),
    name: attribute
  })?.values ?? [];
}

