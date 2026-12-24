import { splitCommas } from "#src/css/parse/syntax/split.js";
import { clamped, MATH_FUNCTIONS, progressOf, rounded, RoundingStrategy } from "./functions.ts";
import { isPlainNumber, isSameMeasure, plainNumber, quantityOf, scaled } from "./quantity.ts";
import type { Quantity } from "./quantity.ts";
import { mathTokens, TokenKind } from "./tokens.ts";
import type { Token } from "./tokens.ts";

// CSS's math, folded to one quantity: sums, products, the functions and the
// constants. A term whose value the build does not know (a % beside a length, a
// custom property, a channel of a color) makes the whole null.

const NONE = "none";
const NO_CLAMP = /^no-clamp\s+/iu;
const DEFAULT_STEP = plainNumber(1);
const CONSTANTS: ReadonlyMap<string, number> = new Map([
  ["pi", Math.PI],
  ["e", Math.E],
  ["infinity", Number.POSITIVE_INFINITY],
  ["-infinity", Number.NEGATIVE_INFINITY],
  ["nan", Number.NaN]
]);
const STRATEGIES: ReadonlyMap<string, RoundingStrategy> = new Map(Object.values(RoundingStrategy).map(strategy => [strategy, strategy]));

interface Cursor {
  readonly tokens: readonly Token[];
  /** The next token to read. */
  position: number;
  /** What the words of the expression stand for, besides the constants. */
  readonly words: ReadonlyMap<string, Quantity>;
}

/** What a sum comes to: named, since the parts of the grammar read each other. */
interface Sum {
  readonly quantity: Quantity | null;
}

/** The names of the functions a value is searched for: `calc(` and every other math function. */
export const MATH_NAMES: readonly string[] = ["calc", "clamp", "round", "progress", ...MATH_FUNCTIONS.keys()];

function operatorAt({ cursor, operators }: {
  cursor: Cursor;
  operators: string;
}) {
  const token = cursor.tokens[cursor.position];
  const operator = token?.kind === TokenKind.OPERATOR ? token.operator : "";
  const isOneOf = operator !== "" && operators.includes(operator);
  return isOneOf ? operator : null;
}

function added({ left, right, sign }: {
  left: Quantity;
  right: Quantity;
  sign: number;
}) {
  const isSummable = isSameMeasure({
    first: left,
    second: right
  });
  return isSummable ? {
    value: left.value + sign * right.value,
    powers: left.powers
  } satisfies Quantity : null;
}

function sum(cursor: Cursor) {
  let total: Quantity | null = product(cursor);
  for (let sign = operatorAt({
    cursor,
    operators: "+-"
  }); sign !== null && total !== null; sign = operatorAt({
    cursor,
    operators: "+-"
  })) {
    cursor.position++;
    const right: Quantity | null = product(cursor);
    total = right === null ? null : added({
      left: total,
      right,
      sign: sign === "+" ? 1 : -1
    });
  }

  const result: Sum = { quantity: total };
  return result;
}

function product(cursor: Cursor) {
  let total: Quantity | null = operand(cursor);
  for (let sign = operatorAt({
    cursor,
    operators: "*/"
  }); sign !== null && total !== null; sign = operatorAt({
    cursor,
    operators: "*/"
  })) {
    cursor.position++;
    const right: Quantity | null = operand(cursor);
    total = right === null ? null : scaled({
      left: total,
      right,
      power: sign === "*" ? 1 : -1
    });
  }

  return total;
}

// The sum inside parentheses, whose opening one was read.
function grouped(cursor: Cursor) {
  const { quantity } = sum(cursor);
  const isClosed = cursor.tokens[cursor.position]?.kind === TokenKind.CLOSE;
  cursor.position++;
  return isClosed ? quantity : null;
}

function constantOf({ word, words }: {
  word: string;
  words: ReadonlyMap<string, Quantity>;
}) {
  const constant = CONSTANTS.get(word);
  return words.get(word) ?? (constant === undefined ? null : plainNumber(constant));
}

function operand(cursor: Cursor) {
  const token = cursor.tokens[cursor.position];
  const { words } = cursor;
  cursor.position++;
  switch (token?.kind) {
    case TokenKind.NUMBER:
      return quantityOf(token);
    case TokenKind.WORD:
      return constantOf({
        word: token.word,
        words
      });
    case TokenKind.OPEN:
      return grouped(cursor);
    case TokenKind.CALL:
      return called({
        name: token.name,
        argumentsText: token.argumentsText,
        words
      });
    default:
      return null;
  }
}

interface Call {
  name: string;
  argumentsText: string;
  words: ReadonlyMap<string, Quantity>;
}

function allFolded({ texts, words }: {
  texts: readonly string[];
  words: ReadonlyMap<string, Quantity>;
}) {
  const quantities = texts.map(text => evaluateMath({
    text,
    words
  }));
  const known = quantities.filter(quantity => quantity !== null);
  return known.length === texts.length ? known : null;
}

// `clamp(low, value, high)`, where a bound may be `none`.
function clampCall({ argumentsText, words }: Call) {
  const texts = splitCommas(argumentsText);
  const [lowText = "", valueText = "", highText = "", ...rest] = texts;
  const isNone = [lowText, highText].map(text => text.toLowerCase() === NONE);
  const quantities = allFolded({
    texts: [valueText, ...[lowText, highText].filter((_, index) => isNone[index] !== true)],
    words
  });
  const isTaken = quantities !== null && rest.length === 0;
  if (!isTaken) {
    return null;
  }

  const [value = null, ...bounds] = quantities;
  const low = isNone[0] === true ? null : bounds.shift() ?? null;
  const high = isNone[1] === true ? null : bounds.shift() ?? null;
  return value === null ? null : clamped({
    low,
    value,
    high
  });
}

// `round(strategy, value, step)`: the strategy may be left out, and so may a number's step of 1.
function roundCall({ argumentsText, words }: Call) {
  const [first = "", ...others] = splitCommas(argumentsText);
  const strategy = STRATEGIES.get(first.toLowerCase());
  const quantities = allFolded({
    texts: strategy === undefined ? [first, ...others] : others,
    words
  });
  const [value, step = DEFAULT_STEP, ...rest] = quantities ?? [];
  const isTaken = value !== undefined && rest.length === 0;
  return isTaken ? rounded({
    strategy: strategy ?? RoundingStrategy.NEAREST,
    value,
    step
  }) : null;
}

function progressCall({ argumentsText, words }: Call) {
  const quantities = allFolded({
    texts: splitCommas(argumentsText.trim().replace(NO_CLAMP, "")),
    words
  });
  return quantities === null ? null : progressOf({
    isClamped: !NO_CLAMP.test(argumentsText.trim()),
    values: quantities
  });
}

const KEYWORD_CALLS: ReadonlyMap<string, (call: Call) => Quantity | null> = new Map<string, (call: Call) => Quantity | null>([
  ["calc", ({ argumentsText, words }) => evaluateMath({
    text: argumentsText,
    words
  })],
  ["clamp", clampCall],
  ["round", roundCall],
  ["progress", progressCall]
]);

function called(call: Call) {
  const keywordCall = KEYWORD_CALLS.get(call.name);
  const isKeywordCall = keywordCall !== undefined;
  if (isKeywordCall) {
    return keywordCall(call);
  }

  const quantities = allFolded({
    texts: splitCommas(call.argumentsText),
    words: call.words
  });
  return quantities === null ? null : MATH_FUNCTIONS.get(call.name)?.(quantities) ?? null;
}

/**
 * What a math expression comes to (`10px * 2`, `sin(45deg)`), or null where it
 * is none or holds something only the running app knows. `words` are names that
 * stand for a value (`size` in a `calc-size()`), besides CSS's constants.
 */
export function evaluateMath({ text, words = new Map() }: {
  text: string;
  words?: ReadonlyMap<string, Quantity>;
}) {
  const tokens = mathTokens(text);
  const isUnreadable = tokens === null || tokens.length === 0;
  if (isUnreadable) {
    return null;
  }

  const cursor: Cursor = {
    tokens,
    position: 0,
    words
  };
  const { quantity } = sum(cursor);
  return cursor.position === tokens.length ? quantity : null;
}

/** The plain number a math expression comes to, or null. */
export function evaluateNumber(text: string) {
  const quantity = evaluateMath({ text });
  const isNumber = quantity !== null && isPlainNumber(quantity);
  return isNumber ? quantity.value : null;
}
