import { splitCommas, splitWords } from "#src/css/parse/syntax/split.js";
import { replaceCalls } from "#src/css/parse/syntax/calls.js";
import type { TemplateElement } from "#src/css/relational/selectors/template-elements.js";
import { UnresolvableSelector } from "#src/css/relational/selectors/unresolvable.js";
import { argumentsOf } from "#src/css/translate/functions/unreadable-value.js";
import { matchesSyntax } from "#src/css/translate/functions/calls/value-syntax.js";

// The functions whose value is another one on each element: `sibling-index()`,
// `sibling-count()` and `attr()`, worked out for an element of the markup.

const ELEMENT_FUNCTION = /(?<![\w-])(?:sibling-index|sibling-count|attr)\(/giu;
const COUNT = /^sibling-count/iu;
const ATTRIBUTE = /^attr/iu;
const TYPE_FUNCTION = /^type\(/iu;
const NUMBER = /^[+-]?(?:\d+(?:\.\d+)?|\.\d+)(?:e[+-]?\d+)?$/iu;
const TEXT_TYPES: ReadonlySet<string> = new Set(["", "raw-string", "string"]);
const NUMBER_TYPES: ReadonlySet<string> = new Set(["number", "integer"]);
const QUOTE = "\"";

/** What an `attr()` with no usable attribute and no fallback makes of its declaration: CSS then leaves it unset. */
const NO_VALUE = "unset";

/** Whether a value has a function that gives each element its own. */
export function hasElementFunction(value: string) {
  return value.search(ELEMENT_FUNCTION) >= 0;
}

function siblingNumber({ element, isCount }: {
  element: TemplateElement;
  isCount: boolean;
}) {
  const { level, name } = element;
  if (!level.isStatic) {
    throw new UnresolvableSelector(`<${name}> has siblings that depend on an {#if}, an {#each}, a component or a snippet, or is the root of the component, so ${isCount ? "sibling-count() cannot count them" : "sibling-index() has no fixed place to give"}: in an {#each items as item, i}, write the value on the element, such as style:width={\`\${i * 10}px\`}`);
  }

  const siblings = level.items.filter(item => item !== null);
  return isCount ? siblings.length : siblings.indexOf(element) + 1;
}

function writtenText({ element, name }: {
  element: TemplateElement;
  name: string;
}) {
  const written = element.attributes.findLast(attribute => attribute.name === name.toLowerCase());
  const isDynamic = written?.text === null || (written === undefined && element.hasSpread);
  if (isDynamic) {
    throw new UnresolvableSelector(`<${element.name}> sets ${name} with an expression or a spread, and attr() reads what the markup writes as text: put the value on the element with a style: directive`);
  }

  return written?.text ?? null;
}

// The attribute's text as the type asks, or null where it is not of that type.
function typedText({ text, type }: {
  text: string;
  type: string;
}) {
  const isText = TEXT_TYPES.has(type.toLowerCase());
  if (isText) {
    return `${QUOTE}${text.replaceAll(QUOTE, `\\${QUOTE}`)}${QUOTE}`;
  }

  const isTyped = TYPE_FUNCTION.test(type);
  if (isTyped) {
    return matchesSyntax({
      value: text.trim(),
      syntax: type
    }) ? text.trim() : null;
  }

  const isNumber = NUMBER.test(text.trim());
  const unit = NUMBER_TYPES.has(type.toLowerCase()) ? "" : type;
  return isNumber ? `${text.trim()}${unit}` : null;
}

function attributeValue({ element, call }: {
  element: TemplateElement;
  call: string;
}) {
  const [asked = "", ...fallback] = splitCommas(argumentsOf(call));
  const [name = "", type = ""] = splitWords(asked);
  const text = writtenText({
    element,
    name
  });
  const value = text === null ? null : typedText({
    text,
    type
  });
  const hasFallback = fallback.length > 0;
  const isEmptyText = !hasFallback && TEXT_TYPES.has(type.toLowerCase());
  const otherwise = isEmptyText ? `${QUOTE}${QUOTE}` : NO_VALUE;
  return value ?? (hasFallback ? valueFor({
    element,
    value: fallback.join(", ")
  }) : otherwise);
}

/**
 * A value with its element functions replaced by what they are for one element.
 * Throws UnresolvableSelector where the markup does not say.
 */
export function valueFor({ element, value }: {
  element: TemplateElement;
  value: string;
}) {
  const replaced: string = replaceCalls({
    value,
    pattern: ELEMENT_FUNCTION,
    replace: call => (ATTRIBUTE.test(call) ? attributeValue({
      element,
      call
    }) : String(
           siblingNumber({
      element,
      isCount: COUNT.test(call)
    })
         ))
  });
  const isUnset = value !== NO_VALUE && replaced.search(/(?<![\w-])unset(?![\w-])/u) >= 0;
  return isUnset ? NO_VALUE : replaced;
}
