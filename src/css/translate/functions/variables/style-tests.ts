import { evaluateMath } from "#src/css/parse/math/expression/evaluate.js";
import { isSameMeasure } from "#src/css/parse/math/expression/quantity.js";
import { settled } from "./references.ts";
import { UnreadableValue } from "#src/css/translate/functions/unreadable-value.js";

// `style(--kind: card)`, `style(--kind)` and `style(1px < --size <= 9px)`: what
// an `if()` asks about the custom properties of the element itself.

const PLAIN = /^(?<name>--[\w-]+)\s*(?::(?<value>.*))?$/su;
const COMPARISON = /(<=|>=|<|>|=)/u;
const CUSTOM_PROPERTY = "--";
const FIRST_COMPARISON = 1;
const COMPARISON_STEP = 2;

const COMPARE: ReadonlyMap<string, (first: number, second: number) => boolean> = new Map<string, (first: number, second: number) => boolean>([
  ["<", (first, second) => first < second],
  ["<=", (first, second) => first <= second],
  [">", (first, second) => first > second],
  [">=", (first, second) => first >= second],
  ["=", (first, second) => first === second]
]);

function normalized(value: string) {
  return settled(value.trim().replaceAll(/\s+/gu, " "));
}

function isOrdered({ left, operator, right }: {
  left: string | null;
  operator: string;
  right: string | null;
}) {
  const first = left === null ? null : evaluateMath({ text: left });
  const second = right === null ? null : evaluateMath({ text: right });
  const isComparable = first !== null && second !== null && isSameMeasure({
    first,
    second
  });
  return isComparable && COMPARE.get(operator)?.(first.value, second.value) === true;
}

/** Whether a style test holds for an element, whose custom properties `valueOf` gives (null for one it has not). */
export function styleTestHolds({ text, valueOf }: {
  text: string;
  valueOf(name: string): string | null;
}) {
  const plain = PLAIN.exec(text.trim())?.groups;
  const isPlain = plain !== undefined;
  if (isPlain) {
    const actual = valueOf(plain["name"] ?? "");
    const { value } = plain;
    const isBoolean = value === undefined;
    return isBoolean ? actual !== null : actual !== null && normalized(actual) === normalized(value);
  }

  const parts = text.split(COMPARISON).map(part => part.trim());
  const sides = parts.filter((_, index) => index % COMPARISON_STEP === 0);
  const isRange = parts.length > 1 && sides.some(side => side.startsWith(CUSTOM_PROPERTY));
  if (!isRange) {
    throw new UnreadableValue(`style(${text}) asks about a property of the element: a style test reads a custom property, such as style(--kind: card)`);
  }

  const values = sides.map(side => (side.startsWith(CUSTOM_PROPERTY) ? valueOf(side) : side));
  return parts
    .filter((_, index) => index % COMPARISON_STEP === FIRST_COMPARISON)
    .every((operator, index) => isOrdered({
      left: values[index] ?? null,
      operator,
      right: values[index + 1] ?? null
    }));
}
