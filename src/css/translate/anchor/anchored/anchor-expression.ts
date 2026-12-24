import { matchingParenthesis, splitCommas, splitWords } from "#src/css/parse/syntax/split.js";
import { parseLength, parsePercent } from "#src/css/parse/math/values.js";
import { AnchorUnit, writeAnchorLength } from "#src/css/translate/anchor/anchor-word.js";
import type { AnchorTerm } from "#src/css/translate/anchor/anchor-word.js";

// Reads a length with `anchor()` or `anchor-size()` in it, alone or in a
// `calc()`, as a sum: the build does it, so a window only adds numbers up.

/** An anchored length that cannot be read, in words for the author. */
export class AnchorValueError extends Error {
  override name = "AnchorValueError";
}

/** Which edge an inset holds: what `inside`, `outside` and `width` mean depends on it. */
interface Side {
  readonly isVertical: boolean;
  readonly isFar: boolean;
  readonly isInset: boolean;
}

/** A sum of px (or a plain number) and anchor terms. */
interface Linear {
  readonly pixels: number;
  readonly terms: readonly AnchorTerm[];
  readonly isNumber: boolean;
}

const MENTION = /(?<![\w-])anchor(?:-size)?\(/iu;
const ANCHOR = "anchor(";
const ANCHOR_SIZE = "anchor-size(";
const GROUPS = ["calc(", "("];
const TOKEN = /^\s*(\+|-|\*|\/|\d*\.?\d+(?:px)?)/iu;
const NAME = /^--[\w-]+$/u;
const HALF = 0.5;
const INSETS = new Map<string, Side>([
  ["top", {
    isVertical: true,
    isFar: false,
    isInset: true
  }],
  ["bottom", {
    isVertical: true,
    isFar: true,
    isInset: true
  }],
  ["left", {
    isVertical: false,
    isFar: false,
    isInset: true
  }],
  ["right", {
    isVertical: false,
    isFar: true,
    isInset: true
  }]
]);
const VERTICAL_PROPERTY = /height|top|bottom/u;
const SIZES = new Map([
  ["width", AnchorUnit.WIDTH],
  ["inline", AnchorUnit.WIDTH],
  ["self-inline", AnchorUnit.WIDTH],
  ["height", AnchorUnit.HEIGHT],
  ["block", AnchorUnit.HEIGHT],
  ["self-block", AnchorUnit.HEIGHT]
]);
const EITHER_AXIS = new Map([
  ["start", 0],
  ["self-start", 0],
  ["end", 1],
  ["self-end", 1],
  ["center", HALF]
]);
const VERTICAL_EDGES = new Map([["top", 0], ["bottom", 1]]);
const HORIZONTAL_EDGES = new Map([["left", 0], ["right", 1]]);

/** Whether a value measures from an anchor. */
export function isAnchorValue(value: string) {
  return MENTION.test(value);
}

function fractionOf({ word, side }: {
  word: string;
  side: Side;
}) {
  const near = side.isFar ? 1 : 0;
  const relative = new Map([["inside", near], ["outside", 1 - near]]);
  const edges = side.isVertical ? VERTICAL_EDGES : HORIZONTAL_EDGES;
  return parsePercent(word) ?? edges.get(word) ?? EITHER_AXIS.get(word) ?? relative.get(word) ?? null;
}

// `--menu bottom, 10px`: the name (which may come second or not at all), the word and the fallback.
function argumentsOf(text: string) {
  const [first = "", fallback, ...rest] = splitCommas(text);
  const words = splitWords(first);
  const names = words.filter(word => NAME.test(word));
  const others = words.filter(word => !NAME.test(word)).map(word => word.toLowerCase());
  const pixels = fallback === undefined ? null : parseLength(fallback);
  const isReadable = names.length <= 1 && others.length <= 1 && rest.length === 0 && (fallback === undefined || pixels !== null);
  if (!isReadable) {
    throw new AnchorValueError("takes an anchor's name, one side or size, and a fallback in px");
  }

  return {
    anchor: names[0] ?? "",
    word: others[0],
    fallback: pixels
  };
}

function edgeTerm({ text, side }: {
  text: string;
  side: Side;
}) {
  if (!side.isInset) {
    throw new AnchorValueError("anchor() is a place, which only top, right, bottom and left take; use anchor-size() for a length");
  }

  const { anchor, word = "", fallback } = argumentsOf(text);
  const fraction = fractionOf({
    word,
    side
  });
  if (fraction === null) {
    const edges = side.isVertical ? "top, bottom" : "left, right";
    throw new AnchorValueError(`anchor() takes ${edges}, start, end, center, inside, outside or a % here, found "${word}"`);
  }

  return {
    anchor,
    unit: AnchorUnit.EDGE,
    fraction,
    factor: 1,
    fallback
  } satisfies AnchorTerm;
}

function sizeTerm({ text, side }: {
  text: string;
  side: Side;
}) {
  const { anchor, word, fallback } = argumentsOf(text);
  const own = side.isVertical ? AnchorUnit.HEIGHT : AnchorUnit.WIDTH;
  const unit = word === undefined ? own : SIZES.get(word);
  if (unit === undefined) {
    throw new AnchorValueError(`anchor-size() takes width, height, block or inline, found "${word}"`);
  }

  return {
    anchor,
    unit,
    fraction: 0,
    factor: 1,
    fallback
  } satisfies AnchorTerm;
}

function scaled({ linear, factor }: {
  linear: Linear;
  factor: number;
}) {
  return {
    pixels: linear.pixels * factor,
    terms: linear.terms.map(term => ({
      ...term,
      factor: term.factor * factor
    })),
    isNumber: linear.isNumber
  } satisfies Linear;
}

function added({ first, second, factor }: {
  first: Linear;
  second: Linear;
  factor: number;
}) {
  const addend = scaled({
    linear: second,
    factor
  });
  return {
    pixels: first.pixels + addend.pixels,
    terms: [...first.terms, ...addend.terms],
    isNumber: first.isNumber && addend.isNumber
  } satisfies Linear;
}

function multiplied({ first, second, isDivision }: {
  first: Linear;
  second: Linear;
  isDivision: boolean;
}) {
  const isByNumber = second.isNumber;
  const isReadable = isByNumber || (first.isNumber && !isDivision);
  if (!isReadable) {
    throw new AnchorValueError("a calc() multiplies and divides a length by a plain number only");
  }

  const [linear, number] = isByNumber ? [first, second] : [second, first];
  return scaled({
    linear,
    factor: isDivision ? 1 / number.pixels : number.pixels
  });
}

// A reader over the text of one calc(): each call takes what it read off the front.
function createReader({ text, side }: {
  text: string;
  side: Side;
}) {
  let rest = text.trim();

  function peek() {
    return TOKEN.exec(rest)?.[1] ?? "";
  }

  function skip(length: number) {
    rest = rest.slice(length).trimStart();
  }

  // `name(...)`: what is between the parentheses
  function inside(name: string) {
    const end = matchingParenthesis({
      text: rest,
      open: name.length - 1
    });
    const content = rest.slice(name.length, end);
    skip(end + 1);
    return content;
  }

  function operand() {
    const lower = rest.toLowerCase();
    const isSize = lower.startsWith(ANCHOR_SIZE);
    const isEdge = lower.startsWith(ANCHOR);
    const isAnchorFunction = isSize || isEdge;
    if (isAnchorFunction) {
      const make = isSize ? sizeTerm : edgeTerm;
      return {
        pixels: 0,
        terms: [make({
          text: inside(isSize ? ANCHOR_SIZE : ANCHOR),
          side
        })],
        isNumber: false
      } satisfies Linear;
    }

    const group = GROUPS.find(name => lower.startsWith(name));
    if (group !== undefined) {
      const sum: Linear = sumOf({
        text: inside(group),
        side
      });
      return sum;
    }

    const token = peek();
    const isNegative = token === "-";
    if (isNegative) {
      skip(1);
      const negated: Linear = operand();
      return scaled({
        linear: negated,
        factor: -1
      });
    }

    const pixels = Number.parseFloat(token);
    if (Number.isNaN(pixels)) {
      throw new AnchorValueError(`a calc() around an anchor adds px, numbers and other anchors, found "${rest}"`);
    }

    skip(token.length);
    return {
      pixels,
      terms: [],
      isNumber: !token.toLowerCase().endsWith("px")
    } satisfies Linear;
  }

  return {
    operand,
    // The operator at the front when it is one of `operators`, taken off
    operator(operators: string) {
      const token = peek();
      const isOperator = token !== "" && operators.includes(token);
      if (isOperator) {
        skip(1);
      }

      return isOperator ? token : null;
    },
    isDone: () => rest === "",
    rest: () => rest
  };
}

function sumOf(input: {
  text: string;
  side: Side;
}) {
  const reader = createReader(input);

  function product() {
    let value = reader.operand();
    for (let operator = reader.operator("*/"); operator !== null; operator = reader.operator("*/")) {
      value = multiplied({
        first: value,
        second: reader.operand(),
        isDivision: operator === "/"
      });
    }

    return value;
  }

  let sum: Linear = product();
  for (let operator = reader.operator("+-"); operator !== null; operator = reader.operator("+-")) {
    sum = added({
      first: sum,
      second: product(),
      factor: operator === "-" ? -1 : 1
    });
  }

  if (!reader.isDone()) {
    throw new AnchorValueError(`cannot read "${reader.rest()}" in a length from an anchor (calc() of px, anchor() and anchor-size())`);
  }

  return sum;
}

/** The word a value measured from an anchor becomes, for the property it is on. Throws an `AnchorValueError`. */
export function anchorWordOf({ property, value }: {
  property: string;
  value: string;
}) {
  const side = INSETS.get(property) ?? {
    isVertical: VERTICAL_PROPERTY.test(property),
    isFar: false,
    isInset: false
  };
  return writeAnchorLength(
    sumOf({
      text: value,
      side
    })
  );
}
