import type { AST } from "svelte/compiler";

type ElementAttribute = AST.RegularElement["attributes"][number];
type AttributeValue = AST.Attribute["value"];

/** An attribute as the markup writes it: its text, or null for a value only the running app knows. */
export interface AttributeFact {
  /** In lower case, as HTML and so CSS compare attribute names. */
  readonly name: string;
  readonly text: string | null;
}

/** The parts of an attribute's value: text and expressions. */
export function valueParts(value: AttributeValue) {
  return value === true ? [] : [value].flat();
}

// The text of an attribute a literal gives: `{5}` is "5"; null for any other expression.
function textOf(value: AttributeValue) {
  const texts = valueParts(value).map(part => {
    if (part.type === "Text") {
      return part.data;
    }

    const { expression } = part;
    const isLiteral = expression.type === "Literal" && expression.value !== null;
    return isLiteral ? String(expression.value) : null;
  });
  const isKnown = texts.every(text => text !== null);
  return isKnown ? texts.join("") : null;
}

// What an attribute writes, or null for one that writes none (`onclick`, `{@attach}`, `class:name`).
function factOf(attribute: ElementAttribute) {
  const isWritten = attribute.type === "Attribute";
  if (isWritten) {
    return {
      name: attribute.name.toLowerCase(),
      text: textOf(attribute.value)
    } satisfies AttributeFact;
  }

  const isBound = attribute.type === "BindDirective" && attribute.name !== "this";
  return isBound ? {
    name: attribute.name.toLowerCase(),
    text: null
  } satisfies AttributeFact : null;
}

/** The attributes an element's markup writes, and whether a spread may add or replace any of them. */
export function attributeFacts(attributes: readonly ElementAttribute[]) {
  const spreadAt = attributes.findLastIndex(({ type }) => type === "SpreadAttribute");
  const hasSpread = spreadAt >= 0;
  const facts = attributes.map((attribute, i) => {
    const fact = factOf(attribute);
    // What a later spread holds wins
    const isKept = fact === null || i > spreadAt;
    return isKept ? fact : {
      ...fact,
      text: null
    };
  });
  return {
    attributes: facts.filter(fact => fact !== null),
    hasSpread
  };
}
