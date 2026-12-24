import type { AttributeTest } from "#src/css/parse/selectors/complex-selector.js";
import { AttributeOperator } from "#src/css/parse/selectors/parts/compound.js";
import type { TemplateElement } from "#src/css/relational/selectors/template-elements.js";
import { matchOf, maybe } from "./formula.ts";
import { canHaveAttribute } from "./element-members.ts";

type Compare = (input: {
  text: string;
  value: string;
}) => boolean;

const COMPARE: ReadonlyMap<AttributeOperator, Compare> = new Map<AttributeOperator, Compare>([
  [AttributeOperator.PRESENT, () => true],
  [AttributeOperator.EQUALS, ({ text, value }) => text === value],
  [AttributeOperator.WORD, ({ text, value }) => value !== "" && text.split(/\s+/u).includes(value)],
  [AttributeOperator.DASH, ({ text, value }) => text === value || text.startsWith(`${value}-`)],
  [AttributeOperator.STARTS, ({ text, value }) => value !== "" && text.startsWith(value)],
  [AttributeOperator.ENDS, ({ text, value }) => value !== "" && text.endsWith(value)],
  [AttributeOperator.CONTAINS, ({ text, value }) => value !== "" && text.includes(value)]
]);

/** Whether an element's markup writes the attribute a selector asks for, with the value it asks. */
export function attributeMatch({ element, test }: {
  element: TemplateElement;
  test: AttributeTest;
}) {
  const name = test.name.toLowerCase();
  const written = element.attributes.findLast(attribute => attribute.name === name);
  const isUnwritten = written === undefined;
  if (isUnwritten) {
    const isPossible = element.hasSpread && canHaveAttribute({
      tag: element.tag,
      name
    });
    return isPossible ? maybe(`<${element.name}> takes attributes from a spread, so whether it has ${name} cannot be told at build time: give it a class`) : matchOf(false);
  }

  const { text } = written;
  const isUnknown = text === null;
  if (isUnknown) {
    return maybe(`<${element.name}> sets ${name} with an expression, so [${name}] cannot be told at build time: set a class from the same expression`);
  }

  const { isCaseInsensitive, operator, value } = test;
  const isMatch = COMPARE.get(operator)?.({
    text: isCaseInsensitive ? text.toLowerCase() : text,
    value: isCaseInsensitive ? value.toLowerCase() : value
  });
  return matchOf(isMatch === true);
}

/** Whether an element has the id a selector asks for. */
export function idMatch({ element, id }: {
  element: TemplateElement;
  id: string;
}) {
  return attributeMatch({
    element,
    test: {
      name: "id",
      operator: AttributeOperator.EQUALS,
      value: id,
      isCaseInsensitive: false
    }
  });
}
