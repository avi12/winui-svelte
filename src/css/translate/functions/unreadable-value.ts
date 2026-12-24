/** A function in a value that cannot be read or worked out, with what is wrong with it. */
export class UnreadableValue extends Error {}

/**
 * Stands in a value for a function that comes to nothing (an `if()` with no
 * branch that holds, a `var()` of nothing): CSS then treats the declaration as
 * `unset`.
 */
export const NOTHING = "-winui-nothing()";

/** The arguments of a function call, as text: what is between its parentheses. */
export function argumentsOf(call: string) {
  return call.slice(call.indexOf("(") + 1, -1).trim();
}
