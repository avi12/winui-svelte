import { matchingParenthesis, splitWords } from "#src/css/parse/syntax/split.js";

// The grammar `@supports`, `@container` and the functions inside them share:
// parenthesised terms and `name(...)` functions, joined by `and` or by `or`,
// each with an optional `not` in front. What a term means is the caller's.

/** The nodes of a parsed condition. */
export const ConditionKind = {
  TERM: "term",
  NOT: "not",
  AND: "and",
  EITHER: "or"
} as const;

/** One of the kinds in `ConditionKind`. */
export type ConditionKind = (typeof ConditionKind)[keyof typeof ConditionKind];

/** One parenthesised thing a condition asks: `(width > 1px)`, or `selector(:hover)`. */
export interface ConditionTerm {
  readonly kind: typeof ConditionKind.TERM;
  /** The function's name, lower case; empty for plain parentheses. */
  readonly name: string;
  /** What stands between the parentheses. */
  readonly text: string;
}

/** A parsed condition. */
export type ConditionNode =
  | ConditionTerm
  | {
    readonly kind: typeof ConditionKind.NOT;
    readonly nodes: readonly [ConditionNode];
  }
  | {
    readonly kind: typeof ConditionKind.AND | typeof ConditionKind.EITHER;
    readonly nodes: readonly ConditionNode[];
  };

type ParseCondition = (text: string) => ConditionNode | null;

const TERM = /^(?<name>-?[a-z][\w-]*)?\(/iu;
const NESTED = /^(?:\(|not\s|-?[a-z][\w-]*\()/iu;

function combinatorOf(word: string | undefined) {
  const combinators = new Map<string, typeof ConditionKind.AND | typeof ConditionKind.EITHER>([
    ["and", ConditionKind.AND],
    ["or", ConditionKind.EITHER]
  ]);
  return combinators.get((word ?? "").toLowerCase()) ?? null;
}

// `(...)` or `name(...)`: the condition nested in plain parentheses, else a term.
function termNode({ word, parse }: {
  word: string;
  parse: ParseCondition;
}) {
  const opening = TERM.exec(word);
  const open = (opening?.[0].length ?? 0) - 1;
  const isClosedAtEnd = opening !== null && matchingParenthesis({
    text: word,
    open
  }) === word.length - 1;
  if (!isClosedAtEnd) {
    return null;
  }

  const name = (opening.groups?.["name"] ?? "").toLowerCase();
  const text = word.slice(open + 1, -1).trim();
  const isNested = name === "" && NESTED.test(text);
  return isNested ? parse(text) : {
    kind: ConditionKind.TERM,
    name,
    text
  } satisfies ConditionNode;
}

// `(a) and (b) and (c)`: every other word is the one combinator.
function combinedNode({ words, parse }: {
  words: readonly string[];
  parse: ParseCondition;
}) {
  const kind = combinatorOf(words[1]);
  const isWellFormed = kind !== null
    && words.length % 2 === 1
    && words.every((word, i) => i % 2 === 0 || combinatorOf(word) === kind);
  if (!isWellFormed) {
    return null;
  }

  const nodes = words.filter((_, i) => i % 2 === 0).map(word => termNode({
    word,
    parse
  }));
  const readable = nodes.filter(node => node !== null);
  return readable.length === nodes.length ? {
    kind,
    nodes: readable
  } satisfies ConditionNode : null;
}

function negatedNode({ words, parse }: {
  words: readonly string[];
  parse: ParseCondition;
}) {
  const [word = "", ...rest] = words;
  const node = rest.length === 0 ? termNode({
    word,
    parse
  }) : null;
  return node === null ? null : {
    kind: ConditionKind.NOT,
    nodes: [node]
  } satisfies ConditionNode;
}

/**
 * Reads `not (a)`, `(a) and (b)`, `(a) or name(b)` and what they nest; null
 * for text that is none of these (`and` beside `or` needs parentheses, as in CSS).
 */
export function parseCondition(text: string) {
  const words = splitWords(text);
  const [first = "", ...rest] = words;
  const isNegation = first.toLowerCase() === "not";
  if (isNegation) {
    return negatedNode({
      words: rest,
      parse: parseCondition
    });
  }

  const isSingle = words.length === 1;
  return isSingle ? termNode({
    word: first,
    parse: parseCondition
  }) : combinedNode({
    words,
    parse: parseCondition
  });
}

function childrenOf(node: ConditionNode) {
  return node.kind === ConditionKind.TERM ? [] : node.nodes;
}

/**
 * Folds a condition from its terms up: `fold` is given a node and what its
 * children came to.
 */
export function foldCondition<Result>({ node, fold }: {
  node: ConditionNode;
  fold: (input: {
    node: ConditionNode;
    children: readonly Result[];
  }) => Result;
}) {
  const inside: ConditionNode[] = [...childrenOf(node)];
  for (const current of inside) {
    inside.push(...childrenOf(current));
  }

  const results = new Map<ConditionNode, Result>();
  function resultOf(current: ConditionNode) {
    return fold({
      node: current,
      children: childrenOf(current).flatMap(child => {
        const result = results.get(child);
        return result === undefined ? [] : [result];
      })
    });
  }
  for (const current of inside.toReversed()) {
    results.set(current, resultOf(current));
  }

  return resultOf(node);
}

/**
 * CSS's three-valued logic: a term nobody knows is null, `not` of it is null
 * too, and it settles an `and` or an `or` only when the others do not.
 */
export function combineHeld({ kind, held }: {
  kind: Exclude<ConditionKind, typeof ConditionKind.TERM>;
  held: readonly (boolean | null)[];
}) {
  const isNegation = kind === ConditionKind.NOT;
  if (isNegation) {
    const [isHeld = null] = held;
    return isHeld === null ? null : !isHeld;
  }

  const isAnd = kind === ConditionKind.AND;
  const isDecided = held.includes(!isAnd);
  if (isDecided) {
    return !isAnd;
  }

  return held.includes(null) ? null : isAnd;
}
