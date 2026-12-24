import { parseMilliseconds } from "#src/css/parse/math/values.js";

/** A time that may be negative (a delay), in milliseconds: `parseMilliseconds` reads the magnitude. */
export function signedMilliseconds(token: string) {
  const isNegative = token.startsWith("-");
  const amount = parseMilliseconds(isNegative ? token.slice(1) : token);
  const sign = isNegative ? -1 : 1;
  return amount === null ? null : sign * amount;
}
