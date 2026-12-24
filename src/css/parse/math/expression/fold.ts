import { replaceCalls, withoutStrings } from "#src/css/parse/syntax/calls.js";
import { splitCommas } from "#src/css/parse/syntax/split.js";
import { evaluateMath, MATH_NAMES } from "./evaluate.ts";
import { finite, spelled } from "./quantity.ts";
import type { Quantity } from "./quantity.ts";

// Math written anywhere in a value, folded where the build knows every term.

/** Finds a math function in a value (each match ends after its opening parenthesis). */
export const MATH_CALL = new RegExp(String.raw`(?<![\w-])(?:${MATH_NAMES.join("|")}|calc-size)\(`, "giu");

const CALC_SIZE = /^calc-size\((?<body>.*)\)$/isu;
const SIZE = "size";
const ANY_BASIS = "any";
// `5e-1`, `+2px` and what else the parsers of a window do not read
const LONG_NUMBER = /(?<![\w#.+-])\+?(?<digits>-?(?:\d+(?:\.\d+)?|\.\d+)(?:e[+-]?\d+)?)(?=[a-z%]|[\s,/)]|$)/giu;
const NEEDS_REWRITING = /^\+|\de[+-]?\d/iu;

// `calc-size(basis, sum)`: with a keyword for a basis, only `size` itself is a size WinUI can take.
function foldedCalcSize(body: string) {
  const [basis = "", expression = "", ...rest] = splitCommas(body);
  const isReadable = basis !== "" && expression !== "" && rest.length === 0;
  const basisSize = evaluateMath({ text: basis });
  const words = new Map<string, Quantity>(basisSize === null ? [] : [[SIZE, basisSize]]);
  const quantity = isReadable ? evaluateMath({
    text: expression,
    words
  }) : null;
  const isFolded = quantity !== null;
  if (isFolded) {
    return spelled(quantity);
  }

  const isBasisItself = isReadable && basis.toLowerCase() !== ANY_BASIS && expression.trim().toLowerCase() === SIZE;
  return isBasisItself ? basis : null;
}

function foldedCall(call: string) {
  const calcSize = CALC_SIZE.exec(call)?.groups?.["body"];
  const isCalcSize = calcSize !== undefined;
  if (isCalcSize) {
    return foldedCalcSize(calcSize);
  }

  const quantity = evaluateMath({ text: call });
  return quantity === null ? null : spelled(quantity);
}

function plainNumbers(value: string) {
  const searched = withoutStrings(value);
  let result = "";
  let index = 0;
  for (const match of searched.matchAll(LONG_NUMBER)) {
    const isRewritten = NEEDS_REWRITING.test(match[0]);
    if (isRewritten) {
      result += `${value.slice(index, match.index)}${finite(Number(match.groups?.["digits"]))}`;
      index = match.index + match[0].length;
    }
  }

  return result + value.slice(index);
}

/**
 * A value with every math function in it (`calc()`, `clamp()`, `round()`,
 * `sin()`...) replaced by what it comes to, and its numbers written out
 * (`5e-1` is `0.5`): lengths, angles, times, percentages and plain numbers,
 * wherever a property takes one. A function that holds something only the
 * running app knows (a % beside a length, a resource) stays as written, for the
 * property's own parser to report.
 */
export function foldMath(value: string) {
  return plainNumbers(
    replaceCalls({
      value,
      pattern: MATH_CALL,
      replace: foldedCall
    })
  );
}
