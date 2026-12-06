import { readFile, writeFile } from "node:fs/promises";

// Writes a live edit into the markup: the start tag Svelte's development build
// recorded for an element (1-based line, 0-based column of its `<`).

const QUOTE = "\"";
const OPEN_BRACE = "{";
const CLOSE_BRACE = "}";
const TAG_END = ">";
const SELF_CLOSE = "/";

/** Where an element's start tag is: the file, the 1-based line and the 0-based column. */
export interface SourceLocation {
  file: string;
  line: number;
  column: number;
}

/** A prop value that can be written as an attribute. */
export type SourceValue = string | number | boolean;

function offsetOf({ text, line, column }: {
  text: string;
  line: number;
  column: number;
}) {
  let offset = 0;
  for (let i = 1; i < line; i += 1) {
    const next = text.indexOf("\n", offset);
    if (next === -1) {
      return -1;
    }

    offset = next + 1;
  }

  return offset + column;
}

// The index after a quoted value or `{expression}` that starts at `from`, or `from` when none does.
function afterValue({ text, from }: {
  text: string;
  from: number;
}) {
  const char = text.charAt(from);
  const isQuote = char === QUOTE || char === "'";
  if (isQuote) {
    const close = text.indexOf(char, from + 1);
    return close === -1 ? text.length : close + 1;
  }

  if (char !== OPEN_BRACE) {
    return from;
  }

  let depth = 0;
  for (let i = from; i < text.length; i += 1) {
    depth += Number(text.charAt(i) === OPEN_BRACE) - Number(text.charAt(i) === CLOSE_BRACE);

    if (depth === 0) {
      return i + 1;
    }
  }

  return text.length;
}

// Where the start tag ends: its `>` (or the `/` before it).
function tagEndOf({ text, start }: {
  text: string;
  start: number;
}) {
  let i = start;
  while (i < text.length) {
    const next = afterValue({
      text,
      from: i
    });
    const isSkipped = next !== i;
    if (isSkipped) {
      i = next;
    } else if (text.charAt(i) === TAG_END) {
      return text.charAt(i - 1) === SELF_CLOSE ? i - 1 : i;
    } else {
      i += 1;
    }
  }

  return -1;
}

function attributePattern(name: string) {
  const escaped = name.replaceAll(/[\\^$.*+?()[\]{}|]/gu, String.raw`\$&`);
  return new RegExp(String.raw`(\s)${escaped}(?:=(?:"[^"]*"|'[^']*'|\{[^}]*\}))?(?=\s|$)`, "u");
}

function attributeText({ name, value }: {
  name: string;
  value: SourceValue;
}) {
  if (typeof value === "string") {
    return `${name}=${QUOTE}${value.replaceAll(QUOTE, "&quot;")}${QUOTE}`;
  }

  return `${name}=${OPEN_BRACE}${String(value)}${CLOSE_BRACE}`;
}

/**
 * The text of a `.svelte` file with one attribute of an element set.
 *
 * @param options - The file's text, where the element's tag starts, and the attribute.
 * @returns The new text, or `null` when no start tag is there.
 */
export function withAttribute({ text, line, column, name, value }: {
  text: string;
  line: number;
  column: number;
  name: string;
  value: SourceValue;
}) {
  const start = offsetOf({
    text,
    line,
    column
  });
  const isTag = start >= 0 && text.charAt(start) === "<";
  if (!isTag) {
    return null;
  }

  const end = tagEndOf({
    text,
    start
  });
  if (end === -1) {
    return null;
  }

  const tag = text.slice(start, end);
  const written = attributeText({
    name,
    value
  });
  const existing = attributePattern(name).exec(tag);
  const replaced = existing === null
    ? `${tag.trimEnd()} ${written}${tag.endsWith(" ") ? " " : ""}`
    : tag.replace(existing[0], () => `${existing[1] ?? " "}${written}`);
  return `${text.slice(0, start)}${replaced}${text.slice(end)}`;
}

/**
 * Writes one attribute into the `.svelte` file that holds an element, at the
 * `source` the inspector reports for it; the dev server then hot swaps it.
 *
 * @param options - The element's `source` and the attribute.
 * @returns Whether a start tag was there to change.
 */
export async function writeAttribute({ source, name, value }: {
  source: SourceLocation;
  name: string;
  value: SourceValue;
}) {
  const text = await readFile(source.file, "utf8");
  const changed = withAttribute({
    text,
    line: source.line,
    column: source.column,
    name,
    value
  });
  if (changed === null) {
    return false;
  }

  await writeFile(source.file, changed);
  return true;
}
