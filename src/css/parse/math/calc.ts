import { evaluateMath, evaluateNumber } from "./expression/evaluate.ts";
import { MATH_CALL } from "./expression/fold.ts";
import { finite, isLength } from "./expression/quantity.ts";

// Math functions read one token at a time, as the property parsers do: the
// whole token is a math function or it is none. `foldMath` folds the ones
// anywhere in a value.

function isMathCall(token: string) {
  return token.trim().search(MATH_CALL) === 0;
}

/** The number a math function of plain numbers comes to; null for anything else (a length, a %, a var()). */
export function evaluateNumberCalc(token: string) {
  const amount = isMathCall(token) ? evaluateNumber(token) : null;
  return amount === null ? null : finite(amount);
}

/**
 * The pixels a math function (`calc()`, `min()`, `clamp()`, `round()`...) of px
 * lengths and plain numbers comes to; null for anything else (a % beside a
 * length, a var(), a length times a length).
 */
export function evaluateCalc(token: string) {
  const quantity = isMathCall(token) ? evaluateMath({ text: token }) : null;
  const isPixels = quantity !== null && isLength(quantity);
  return isPixels ? finite(quantity.value) : null;
}
