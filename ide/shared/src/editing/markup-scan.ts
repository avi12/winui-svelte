import { type AST, parse } from "svelte/compiler";
import {
  type AttributeNode,
  type AttributeValue,
  type TagNode,
  ValueKind
} from "winui-svelte-ide/editing/markup-nodes.ts";
import { scanTagsByText } from "winui-svelte-ide/editing/markup-scan-text.ts";
import { stringBindingsOf } from "winui-svelte-ide/editing/string-bindings.ts";

const ATTRIBUTE_NAME = /^[^\s=/>{]+/u;
const ATTRIBUTE_TYPES = new Set([
  "Attribute",
  "BindDirective",
  "ClassDirective",
  "OnDirective",
  "StyleDirective",
  "UseDirective",
  "TransitionDirective",
  "AnimateDirective",
  "LetDirective"
]);

interface Span {
  type: string;
  start: number;
  end: number;
}

interface Tag {
  name: string;
  start: number;
  attributes: Span[];
}

let lastText: string | undefined;
let lastTags: TagNode[] = [];

// The fragments a template node holds, which are where more tags can be
function fragmentsOf(node: AST.Fragment["nodes"][number]) {
  if (node.type === "IfBlock") {
    return [node.consequent, node.alternate];
  }

  if (node.type === "EachBlock") {
    return [node.body, node.fallback];
  }

  if (node.type === "AwaitBlock") {
    return [node.pending, node.then, node.catch];
  }

  if (node.type === "SnippetBlock") {
    return [node.body];
  }

  return "fragment" in node ? [node.fragment] : [];
}

function collectTags({ fragment, tags }: { fragment: AST.Fragment | null | undefined; tags: Tag[] }) {
  for (const node of fragment?.nodes ?? []) {
    if ("attributes" in node && "name" in node) {
      tags.push({
        name: node.name,
        start: node.start,
        attributes: node.attributes
      });
    }

    for (const child of fragmentsOf(node)) {
      collectTags({
        fragment: child,
        tags
      });
    }
  }
}

function skipBlank({ text, start }: { text: string; start: number }) {
  let cursor = start;
  while (cursor < text.length && /\s/u.test(text.charAt(cursor))) {
    cursor += 1;
  }

  return cursor;
}

// What the compiler gives is where an attribute starts and ends (an arrow with `>` in it, a quote, a brace); the name
// and the value are cut from that range
function attributeOf({ text, span }: { text: string; span: Span }) {
  const range = text.slice(span.start, span.end);
  const name = ATTRIBUTE_NAME.exec(range)?.[0];
  if (name === undefined) {
    return undefined;
  }

  const nameEnd = span.start + name.length;
  const equals = skipBlank({
    text,
    start: nameEnd
  });
  const hasValue = text.charAt(equals) === "=" && equals < span.end;
  if (!hasValue) {
    return {
      name,
      start: span.start,
      end: nameEnd,
      value: undefined
    } satisfies AttributeNode;
  }

  const start = skipBlank({
    text,
    start: equals + 1
  });
  const first = text.charAt(start);
  const kinds = new Map([
    ["{", ValueKind.EXPRESSION],
    ['"', ValueKind.QUOTED],
    ["'", ValueKind.QUOTED]
  ]);
  const kind = kinds.get(first) ?? ValueKind.BARE;
  return {
    name,
    start: span.start,
    end: span.end,
    value: {
      kind,
      start,
      end: span.end,
      text: text.slice(start, span.end)
    }
  } satisfies AttributeNode;
}

function tagNodeOf({ text, tag }: { text: string; tag: Tag }) {
  const node: TagNode = {
    name: tag.name,
    start: tag.start,
    nameEnd: tag.start + 1 + tag.name.length,
    attributes: [],
    shorthands: []
  };
  for (const span of tag.attributes.filter(attribute => ATTRIBUTE_TYPES.has(attribute.type))) {
    const attribute = attributeOf({
      text,
      span
    });
    const isShorthand = text.charAt(span.start) === "{" && span.type === "Attribute";
    if (isShorthand) {
      const inner = text.slice(span.start + 1, span.end - 1);
      const name = inner.trim();
      const start = span.start + 1 + inner.length - inner.trimStart().length;
      node.shorthands.push({
        name,
        start,
        end: start + name.length,
        value: undefined
      });
    } else if (attribute !== undefined) {
      node.attributes.push(attribute);
    }
  }

  return node;
}

function scanTagsByAst(text: string) {
  const root = parse(text, {
    modern: true,
    loose: true
  });
  const tags: Tag[] = [];
  collectTags({
    fragment: root.fragment,
    tags
  });
  for (const [name, block] of [
    ["script", root.module],
    ["script", root.instance],
    ["style", root.css]
  ] as const) {
    if (block) {
      tags.push({
        name,
        start: block.start,
        attributes: block.attributes
      });
    }
  }

  return tags
    .sort((left, right) => left.start - right.start)
    .map(tag =>
      tagNodeOf({
        text,
        tag
      })
    );
}

/**
 * Every tag of a Svelte file with its attributes and where each sits, as the Svelte compiler parses it (the contents of
 * `script` and `style` are not read as tags). A file the compiler cannot parse yet, as one with an open quote while it
 * is typed, is read from its text instead.
 * @example
 * scanTags('<Icon glyph="Save" />')[0]?.name; // "Icon"
 * scanTags("<b>{x}</b>").map(tag => tag.name); // ["b"]
 * scanTags("plain text"); // []
 */
export function scanTags(text: string) {
  if (text === lastText) {
    return lastTags;
  }

  let tags: TagNode[];
  try {
    tags = scanTagsByAst(text);
  } catch {
    tags = scanTagsByText(text);
  }

  lastText = text;
  lastTags = tags;
  return tags;
}

function valueOf({
  tag,
  attribute,
  value
}: {
  tag: string;
  attribute: string;
  value: {
    start: number;
    end: number;
    text: string;
  };
}) {
  return {
    tag,
    attribute,
    value: value.text.slice(1, -1),
    valueStart: value.start + 1,
    valueEnd: value.end - 1
  } satisfies AttributeValue;
}

/**
 * Every attribute with a quoted value in the tags of a Svelte file, with where the value sits.
 * @example
 * scanAttributes('<Icon glyph="Save" />')[0]?.value; // "Save"
 * scanAttributes("<Icon glyph={x} />"); // []
 * scanAttributes('<Icon glyph="" />')[0]?.value; // ""
 */
export function scanAttributes(text: string) {
  return scanTags(text).flatMap(tag =>
    tag.attributes.flatMap(attribute => {
      const { value } = attribute;
      const isClosed = value?.kind === ValueKind.QUOTED && value.text.length >= 2;
      const isQuoted = isClosed && value.text.endsWith(value.text.charAt(0));
      return isQuoted
        ? [
            valueOf({
              tag: tag.name,
              attribute: attribute.name,
              value
            })
          ]
        : [];
    })
  );
}

/**
 * Every attribute whose value is an expression (`prop={...}`) in the tags of a Svelte file; the value is what sits
 * between the braces.
 * @example
 * scanExpressionAttributes("<Icon glyph={FluentGlyph.Save} />")[0]?.value; // "FluentGlyph.Save"
 * scanExpressionAttributes('<Icon glyph="Save" />'); // []
 * scanExpressionAttributes("<Icon {glyph} />"); // []
 */
export function scanExpressionAttributes(text: string) {
  return scanTags(text).flatMap(tag =>
    tag.attributes.flatMap(attribute => {
      const { value } = attribute;
      const isClosed = value?.kind === ValueKind.EXPRESSION && value.text.endsWith("}");
      return isClosed
        ? [
            valueOf({
              tag: tag.name,
              attribute: attribute.name,
              value
            })
          ]
        : [];
    })
  );
}

/**
 * Every `{name}` shorthand in the tags of a Svelte file, as an expression attribute whose value is the name.
 * @example
 * scanShorthandAttributes("<Icon {glyph} />")[0]?.attribute; // "glyph"
 * scanShorthandAttributes("<Icon glyph={glyph} />"); // []
 * scanShorthandAttributes("<Icon {...rest} />"); // []
 */
export function scanShorthandAttributes(text: string) {
  return scanTags(text).flatMap(tag =>
    tag.shorthands.map(
      shorthand =>
        ({
          tag: tag.name,
          attribute: shorthand.name,
          value: shorthand.name,
          valueStart: shorthand.start,
          valueEnd: shorthand.end
        }) satisfies AttributeValue
    )
  );
}

/**
 * The names a Svelte file binds to a string known without running it: `const icon = "Save"`, `let icon =
 * $state("Save")`, and a default of `$props()` (`let { icon = "Save" } = $props()`).
 * @example
 * stringBindings('<script>const icon = "Save";</script>').get("icon"); // "Save"
 * stringBindings('<script>let { icon = "Save" } = $props();</script>').get("icon"); // "Save"
 * stringBindings("<p />").size; // 0
 */
export function stringBindings(text: string) {
  try {
    return stringBindingsOf(
      parse(text, {
        modern: true,
        loose: true
      })
    );
  } catch {
    return new Map<string, string>();
  }
}
