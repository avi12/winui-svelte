import { scanTags } from "winui-svelte-ide/editing/markup-scan.ts";
import { type AttributeNode, ValueKind } from "winui-svelte-ide/editing/markup-nodes.ts";

const CLASS_ATTRIBUTE = "class";
const CLASS_DIRECTIVE = "class:";
const STRING_LITERAL = /(["'])((?:(?!\1)[^\\\n])*)\1/gu;
const CLASS_TOKEN = /-?[_a-zA-Z][\w-]*/gu;
const ARRAY_OPENERS = new Set(["[", ","]);
const ARRAY_CLOSERS = new Set([",", "]"]);
const KEY_OPENERS = new Set(["{", ","]);
const KEY_CLOSER = ":";
const SPACE = /\s/u;

/** Text a component's markup uses as class names: where it starts and ends (inside any quotes), and what it says. */
export interface ClassHost {
  start: number;
  end: number;
  content: string;
}

export interface ClassName {
  name: string;
  start: number;
  end: number;
}

function isComponent(tagName: string) {
  return /^\p{Lu}/u.test(tagName);
}

function neighbour({ text, from, step }: { text: string; from: number; step: 1 | -1 }) {
  for (let index = from; index >= 0 && index < text.length; index += step) {
    const character = text.charAt(index);
    if (!SPACE.test(character)) {
      return character;
    }
  }

  return "";
}

function isArrayElementOrKey({ expression, start, end }: { expression: string; start: number; end: number }) {
  const before = neighbour({
    text: expression,
    from: start - 1,
    step: -1
  });
  const after = neighbour({
    text: expression,
    from: end,
    step: 1
  });
  const isArrayElement = ARRAY_OPENERS.has(before) && ARRAY_CLOSERS.has(after);
  const isObjectKey = KEY_OPENERS.has(before) && after === KEY_CLOSER;
  return isArrayElement || isObjectKey;
}

function hostsOfExpression({ expression, offset }: { expression: string; offset: number }) {
  return [...expression.matchAll(STRING_LITERAL)].flatMap(literal => {
    const end = literal.index + literal[0].length;
    const isHost = isArrayElementOrKey({
      expression,
      start: literal.index,
      end
    });
    const content = literal[2] ?? "";
    return isHost
      ? [
          {
            start: offset + literal.index + 1,
            end: offset + end - 1,
            content
          }
        ]
      : [];
  });
}

function hostsOfAttribute(attribute: AttributeNode) {
  const isDirective = attribute.name.startsWith(CLASS_DIRECTIVE) && attribute.name.length > CLASS_DIRECTIVE.length;
  if (isDirective) {
    return [
      {
        start: attribute.start + CLASS_DIRECTIVE.length,
        end: attribute.start + attribute.name.length,
        content: attribute.name.slice(CLASS_DIRECTIVE.length)
      }
    ];
  }

  const { value } = attribute;
  const isClassExpression = attribute.name === CLASS_ATTRIBUTE && value?.kind === ValueKind.EXPRESSION;
  return isClassExpression
    ? hostsOfExpression({
        expression: value.text,
        offset: value.start
      })
    : [];
}

/**
 * The text a component's markup uses as class names, which no HTML or CSS support sees: the quoted strings of an array
 * and the quoted keys of an object inside `class={...}` on a component, and the `class:name` directives of one.
 */
export function classHosts(text: string) {
  return scanTags(text)
    .filter(tag => isComponent(tag.name))
    .flatMap(tag => tag.attributes.flatMap(attribute => hostsOfAttribute(attribute)));
}

/** The class names inside a host, each with where it is written. */
export function classNamesOf(host: ClassHost) {
  return [...host.content.matchAll(CLASS_TOKEN)].map(token => ({
    name: token[0],
    start: host.start + token.index,
    end: host.start + token.index + token[0].length
  }));
}
