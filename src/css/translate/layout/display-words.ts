import { splitWords } from "#src/css/parse/math/values.js";

const INLINE = "inline";
const FLOW_ROOT = "flow-root";
const OUTER_WORDS: ReadonlySet<string> = new Set(["block", INLINE]);
// The inner displays, as the one word an outer `block` or `inline` makes of each. A WinUI element always
// lays its content out for itself, which is what a flow root is, so `flow-root` is `block`.
const INNER_WORDS: ReadonlyMap<string, {
  readonly block: string;
  readonly inline: string;
}> = new Map([
  ["flow", {
    block: "block",
    inline: INLINE
  }],
  [FLOW_ROOT, {
    block: "block",
    inline: "inline-block"
  }],
  ["flex", {
    block: "flex",
    inline: "inline-flex"
  }],
  ["grid", {
    block: "grid",
    inline: "inline-grid"
  }]
]);
const PAIR = 2;

/**
 * A `display` in the one word the lowering reads: `block flex` is `flex`,
 * `inline flow-root` is `inline-block` and `flow-root` is `block`. A value that
 * is none of those comes back as it is.
 */
export function displayWord(value: string) {
  const text = value.trim().toLowerCase();
  const words = splitWords(text);
  const outer = words.find(word => OUTER_WORDS.has(word));
  const innerName = words.find(word => INNER_WORDS.has(word));
  const inner = INNER_WORDS.get(innerName ?? "");
  const isInnerAlone = words.length === 1 && innerName === FLOW_ROOT;
  const isPair = words.length === PAIR && outer !== undefined;
  const isNamed = inner !== undefined && (isInnerAlone || isPair);
  if (!isNamed) {
    return text;
  }

  return outer === INLINE ? inner.inline : inner.block;
}
