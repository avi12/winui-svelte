import { resolveModernColor } from "#src/css/parse/color/modern-colors.js";
import { parseDegrees } from "#src/css/parse/math/angles.js";
import { parseLength, parseMilliseconds, parseNumber, parsePercent } from "#src/css/parse/math/values.js";

// The types a `@function` and an `attr()` give a value: `<length>`,
// `<length> | auto`, `type(<color>)`. A value the build does not know yet
// (another function, a list) is taken as it is.

const TYPE_FUNCTION = /^type\((?<syntax>.*)\)$/isu;
const TYPE_NAME = /^<(?<name>[a-z-]+)(?:\s+\[.*\])?>$/iu;
// `currentcolor`, `Canvas`: the property's own parser knows the names
const COLOR_WORD = /^[a-z]+$/iu;
const ALTERNATIVE = "|";
const OPEN_VALUE = /(?<![\w-])(?:var|if|attr|sibling-index|sibling-count)\(|[+#]$/iu;

const TYPES: ReadonlyMap<string, (value: string) => boolean> = new Map<string, (value: string) => boolean>([
  ["length", value => parseLength(value) !== null],
  ["length-percentage", value => parseLength(value) !== null || parsePercent(value) !== null],
  ["percentage", value => parsePercent(value) !== null],
  ["number", value => parseNumber(value) !== null],
  ["integer", value => Number.isInteger(parseNumber(value))],
  ["angle", value => parseDegrees(value) !== null],
  ["time", value => parseMilliseconds(value) !== null],
  ["color", value => COLOR_WORD.test(value) || resolveModernColor({
     token: value 
  }) !== null],
  ["custom-ident", value => /^-?[a-z_][\w-]*$/iu.test(value)],
  ["string", value => /^(?<quote>["']).*\k<quote>$/su.test(value)]
]);

/** Whether a value is what a type asks; a type or a value that cannot be told here is taken. */
export function matchesSyntax({ value, syntax }: {
  value: string;
  syntax: string;
}) {
  const text = TYPE_FUNCTION.exec(syntax.trim())?.groups?.["syntax"] ?? syntax.trim();
  const isUntyped = text === "" || text === "*" || OPEN_VALUE.test(value) || OPEN_VALUE.test(text);
  if (isUntyped) {
    return true;
  }

  return text.split(ALTERNATIVE).some(alternative => {
    const word = alternative.trim();
    const name = TYPE_NAME.exec(word)?.groups?.["name"]?.toLowerCase();
    const test = name === undefined ? undefined : TYPES.get(name);
    const isKeyword = name === undefined && word.toLowerCase() === value.trim().toLowerCase();
    const isUnknownType = name !== undefined && test === undefined;
    return isKeyword || isUnknownType || test?.(value.trim()) === true;
  });
}
