import { type TagNode, ValueKind } from "winui-svelte-ide/editing/markup-nodes.ts";

const QUOTES = new Set(['"', "'"]);
const RAW_TEXT_TAGS = new Set(["script", "style"]);
const TAG_START = /<([A-Za-z][\w.:-]*)/y;
const ATTRIBUTE_NAME = /[^\s=/>{]+/y;
const BARE_VALUE = /[^\s>]*/y;
const SHORTHAND = /^\{\s*([A-Za-z_$][\w$]*)\s*\}$/u;

function skipBraces({ text, start }: { text: string; start: number }) {
  let depth = 0;
  let quote = "";
  for (let i = start; i < text.length; i += 1) {
    const char = text.charAt(i);
    const isQuoted = quote !== "";
    if (isQuoted) {
      const isEscape = char === "\\";
      i += isEscape ? 1 : 0;
      quote = char === quote ? "" : quote;
      continue;
    }

    const isQuote = QUOTES.has(char) || char === "`";
    quote = isQuote ? char : "";
    depth += char === "{" ? 1 : 0;
    depth -= char === "}" ? 1 : 0;
    const isClosed = !isQuote && depth === 0;
    if (isClosed) {
      return i + 1;
    }
  }

  return text.length;
}

function skipBlank({ text, start }: { text: string; start: number }) {
  let cursor = start;
  while (cursor < text.length && /\s/u.test(text.charAt(cursor))) {
    cursor += 1;
  }

  return cursor;
}

function scanValue({ text, start }: { text: string; start: number }) {
  const first = text.charAt(start);
  if (QUOTES.has(first)) {
    const closing = text.indexOf(first, start + 1);
    const end = closing === -1 ? text.length : closing + 1;
    return {
      kind: ValueKind.QUOTED,
      start,
      end,
      text: text.slice(start, end)
    };
  }

  const isExpression = first === "{";
  if (isExpression) {
    const end = skipBraces({
      text,
      start
    });
    return {
      kind: ValueKind.EXPRESSION,
      start,
      end,
      text: text.slice(start, end)
    };
  }

  BARE_VALUE.lastIndex = start;
  const end = start + (BARE_VALUE.exec(text)?.[0].length ?? 0);
  return {
    kind: ValueKind.BARE,
    start,
    end,
    text: text.slice(start, end)
  };
}

function scanTag({ text, tag }: { text: string; tag: TagNode }) {
  let cursor = skipBlank({
    text,
    start: tag.nameEnd
  });
  while (cursor < text.length) {
    const char = text.charAt(cursor);
    const isEnd = char === ">" || (char === "/" && text.charAt(cursor + 1) === ">");
    if (isEnd) {
      return cursor + 1;
    }

    const isBrace = char === "{";
    if (isBrace) {
      const braceEnd = skipBraces({
        text,
        start: cursor
      });
      const shorthand = SHORTHAND.exec(text.slice(cursor, braceEnd))?.[1];
      if (shorthand !== undefined) {
        const nameStart = text.indexOf(shorthand, cursor);
        tag.shorthands.push({
          name: shorthand,
          start: nameStart,
          end: nameStart + shorthand.length,
          value: undefined
        });
      }

      cursor = skipBlank({
        text,
        start: braceEnd
      });
      continue;
    }

    ATTRIBUTE_NAME.lastIndex = cursor;
    const name = ATTRIBUTE_NAME.exec(text);
    const hasNoName = name === null;
    if (hasNoName) {
      cursor += 1;
      continue;
    }

    const attributeStart = cursor;
    const nameEnd = cursor + name[0].length;
    cursor = skipBlank({
      text,
      start: nameEnd
    });
    const hasValue = text.charAt(cursor) === "=";
    if (!hasValue) {
      tag.attributes.push({
        name: name[0],
        start: attributeStart,
        end: nameEnd,
        value: undefined
      });
      continue;
    }

    const value = scanValue({
      text,
      start: skipBlank({
        text,
        start: cursor + 1
      })
    });
    tag.attributes.push({
      name: name[0],
      start: attributeStart,
      end: value.end,
      value
    });
    cursor = skipBlank({
      text,
      start: value.end
    });
  }

  return cursor;
}

/**
 * The tags of a Svelte file read from its text alone, for a file the Svelte compiler cannot parse (an unterminated
 * quote or brace while it is being typed), so that the editor keeps its previews until the file parses again.
 * Skips the contents of `script` and `style`.
 * @example
 * scanTagsByText('<A glyph="Sa').map(tag => tag.name); // ["A"]
 * scanTagsByText("<B {x} />")[0]?.shorthands.length; // 1
 * scanTagsByText("plain text"); // []
 */
export function scanTagsByText(text: string) {
  const tags: TagNode[] = [];
  let cursor = text.indexOf("<");
  while (cursor !== -1 && cursor < text.length) {
    TAG_START.lastIndex = cursor;
    const match = TAG_START.exec(text);
    const isTag = match !== null && match[1] !== undefined;
    if (!isTag) {
      cursor = text.indexOf("<", cursor + 1);
      continue;
    }

    const name = match[1] ?? "";
    const tag: TagNode = {
      name,
      start: cursor,
      nameEnd: cursor + match[0].length,
      attributes: [],
      shorthands: []
    };
    tags.push(tag);
    const afterTag = scanTag({
      text,
      tag
    });
    const isRawText = RAW_TEXT_TAGS.has(name.toLowerCase());
    const closing = isRawText ? text.indexOf(`</${name}`, afterTag) : afterTag;
    cursor = text.indexOf("<", closing === -1 ? text.length : closing);
  }

  return tags;
}
