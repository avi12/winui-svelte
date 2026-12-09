// What `justify-content`, `align-items`, `align-content`, `align-self` and
// `justify-self` mean to a wrapping canvas and its children.

import type { GroupInput } from "#src/css/translate/engine/property-kit.js";
import { WrapAlign, WrapSpread } from "./wrap-write.ts";
import { Reader } from "#src/css/parse/syntax/reader.js";

const NORMAL = "normal";

const ALIGN_WORDS: ReadonlyMap<string, WrapAlign> = new Map([
  ["flex-start", WrapAlign.FLEX_START],
  ["center", WrapAlign.CENTER],
  ["flex-end", WrapAlign.FLEX_END],
  ["start", WrapAlign.START],
  ["self-start", WrapAlign.START],
  ["end", WrapAlign.END],
  ["self-end", WrapAlign.END]
]);

const JUSTIFY_WORDS: ReadonlyMap<string, WrapSpread> = new Map([
  ...Object.values(WrapSpread).filter(how => how !== WrapSpread.STRETCH).map(how => [how, how] as const),
  [NORMAL, WrapSpread.FLEX_START],
  ["left", WrapSpread.START],
  ["right", WrapSpread.END]
]);

const CONTENT_WORDS: ReadonlyMap<string, WrapSpread> = new Map([
  ...Object.values(WrapSpread).map(how => [how, how] as const),
  [NORMAL, WrapSpread.FLEX_START]
]);

// The property's value in `words`; the fallback when it is not declared, null (reported) when unknown.
function wordOf<Value>({ input, property, words, fallback }: {
  input: GroupInput;
  property: string;
  words: ReadonlyMap<string, Value>;
  fallback: Value;
}) {
  const declaration = input.computed.get(property);
  const isUndeclared = declaration === undefined;
  if (isUndeclared) {
    return fallback;
  }

  const value = words.get(declaration.value.toLowerCase()) ?? null;
  const isUnknown = value === null;
  if (isUnknown) {
    new Reader(declaration, input.options).error(`${property}: ${declaration.value} has no WinUI meaning on a wrapping canvas (it takes ${[...words.keys()].join(", ")})`);
  }

  return value;
}

/** The alignment of a wrapping canvas; null when a value was reported. */
export function wrapAlignment(input: GroupInput) {
  const justify = wordOf({
    input,
    property: "justify-content",
    words: JUSTIFY_WORDS,
    fallback: WrapSpread.FLEX_START
  });
  const alignItems = wordOf({
    input,
    property: "align-items",
    words: ALIGN_WORDS,
    fallback: WrapAlign.FLEX_START
  });
  const alignContent = wordOf({
    input,
    property: "align-content",
    words: CONTENT_WORDS,
    fallback: WrapSpread.FLEX_START
  });
  const isUnusable = justify === null || alignItems === null || alignContent === null;
  return isUnusable ? null : {
    justify,
    alignItems,
    alignContent
  };
}

/** The alignment a child's `align-self` or `justify-self` asks of a wrapping canvas, if any. */
export function selfAlignment(word: string) {
  return ALIGN_WORDS.get(word.toLowerCase()) ?? null;
}
