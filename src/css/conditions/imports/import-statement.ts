import { matchingParenthesis } from "#src/css/parse/syntax/split.js";

// `@import url("./a.css") layer(base) supports(display: grid) screen;`

/** What an `@import` says: the file, and what its rules are put under. */
export interface ImportStatement {
  /** The file as written. */
  readonly specifier: string;
  /** The layer its rules go in: null for none, empty for one with no name. */
  readonly layer: string | null;
  /** The condition of its `supports()`, empty for none. */
  readonly supports: string;
  /** The media queries after it, empty for none. */
  readonly media: string;
}

const LOCATION = /^(?:url\(\s*(?:"(?<doubleUrl>[^"]*)"|'(?<singleUrl>[^']*)'|(?<bareUrl>[^"')\s]+))\s*\)|"(?<double>[^"]*)"|'(?<single>[^']*)')(?<rest>[\s\S]*)$/iu;
const LAYER = /^layer(?![\w-])/iu;
const SUPPORTS = /^supports\(/iu;
const DECLARATION = /^-{0,2}[a-z_][\w-]*\s*:/iu;

// `name(...)` at the start of a text: what is between the parentheses and what follows them.
function takeCall(text: string) {
  const open = text.indexOf("(");
  const close = matchingParenthesis({
    text,
    open
  });
  return {
    inside: text.slice(open + 1, close).trim(),
    rest: text.slice(close + 1).trim()
  };
}

function takeLayer(text: string) {
  const match = LAYER.exec(text);
  const isLayered = match !== null;
  if (!isLayered) {
    return {
      layer: null,
      rest: text
    };
  }

  const isNamed = text.startsWith("(", match[0].length);
  if (!isNamed) {
    return {
      layer: "",
      rest: text.slice(match[0].length).trim()
    };
  }

  const { inside, rest } = takeCall(text);
  return {
    layer: inside,
    rest
  };
}

function takeSupports(text: string) {
  const isConditional = SUPPORTS.test(text);
  if (!isConditional) {
    return {
      supports: "",
      rest: text
    };
  }

  const { inside, rest } = takeCall(text);
  return {
    supports: DECLARATION.test(inside) ? `(${inside})` : inside,
    rest
  };
}

/** Reads the prelude of an `@import`; null when it names no file. */
export function readImportStatement(prelude: string) {
  const groups = LOCATION.exec(prelude.trim())?.groups;
  const specifier = [groups?.["doubleUrl"], groups?.["singleUrl"], groups?.["bareUrl"], groups?.["double"], groups?.["single"]].find(text => text !== undefined);
  const isUnreadable = specifier === undefined || specifier === "";
  if (isUnreadable) {
    return null;
  }

  const layered = takeLayer((groups?.["rest"] ?? "").trim());
  const conditional = takeSupports(layered.rest);
  return {
    specifier,
    layer: layered.layer,
    supports: conditional.supports,
    media: conditional.rest
  } satisfies ImportStatement;
}
