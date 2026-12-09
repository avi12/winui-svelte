import { applyClass } from "./attributes.ts";
import { applyInlineStyle } from "./attributes.ts";
import { definitionsHandler } from "./attributes.ts";
import type { ElementAttributeHandler } from "./host-types.ts";
import { CLASS_ATTRIBUTE } from "./registry.ts";
import { INLINE_STYLE_ATTRIBUTE } from "./registry.ts";
import type { AttributeHandler } from "./host-types.ts";
import { ATTACHED_SEPARATOR } from "./registry.ts";
import { applyAttached } from "./sync.ts";
import { applyProperty } from "./attributes.ts";
import type { WinuiElement } from "./host-types.ts";
import type { NativeValue } from "#src/winrt/native-value.js";


export const elementAttributes = new Map<string, ElementAttributeHandler>([
  [CLASS_ATTRIBUTE, applyClass],
  [INLINE_STYLE_ATTRIBUTE, applyInlineStyle]
]);

const namedAttributes = new Map<string, AttributeHandler>([
  ["columns", definitionsHandler({
    typeTag: "column-definition",
    collectionName: "columnDefinitions",
    sizeName: "width"
  })],
  ["rows", definitionsHandler({
    typeTag: "row-definition",
    collectionName: "rowDefinitions",
    sizeName: "height"
  })]
]);

/** The handler of an attribute. */
function attributeHandler(name: string) {
  return namedAttributes.get(name) ?? (name.includes(ATTACHED_SEPARATOR) ? applyAttached : applyProperty);
}

/** Applies an attribute to a node. */
export function applyAttribute({ element, name, value }: {
  element: WinuiElement;
  name: string;
  value: NativeValue;
}) {
  const control = element.native.control;
  if (!control) {
    return;
  }

  const elementAttribute = elementAttributes.get(name);
  if (elementAttribute) {
    elementAttribute({
      element,
      control,
      value
    });
  } else {
    attributeHandler(name)({
      control,
      name,
      value
    });
  }
}
