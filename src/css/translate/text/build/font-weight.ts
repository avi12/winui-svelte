import { parseNumber } from "#src/css/parse/math/values.js";
import { NORMAL } from "#src/css/translate/text/text-properties.js";
import type { Declaration } from "#src/css/translate/types.js";
import { FONT } from "./font-size.ts";
import { systemFontResource } from "./system-fonts.ts";
import { typeRampSteps } from "./type-steps.ts";

/** The property that sets the weight of a text. */
export const FONT_WEIGHT = "font-weight";

const REGULAR = 400;
const WEIGHTS: ReadonlyMap<string, number> = new Map([[NORMAL, REGULAR], ["bold", 700]]);

// CSS's table for `bolder` and `lighter`: the weight for one up to a limit around it.
const BOLDER: readonly (readonly [number, number])[] = [[349, REGULAR], [549, 700], [899, 900]];
const LIGHTER: readonly (readonly [number, number])[] = [[549, 100], [749, REGULAR], [1000, 700]];

function weightOfWord(word: string) {
  return WEIGHTS.get(word.toLowerCase()) ?? parseNumber(word);
}

/** The weight a `font-weight` or `font` declaration gives a text, or null where only the elements around or the running app know. */
export function fontWeightIn({ declaration, words }: {
  declaration: Declaration;
  words: readonly string[];
}) {
  const [first = ""] = words;
  if (declaration.property !== FONT) {
    return weightOfWord(first);
  }

  const step = typeRampSteps().find(({ property }) => first === `var(${property})`);
  const written = words.map(weightOfWord).findLast(weight => weight !== null && weight !== REGULAR);
  const isSystemFont = systemFontResource(first) !== undefined;
  return isSystemFont ? REGULAR : weightOfWord(step?.weight ?? "") ?? written ?? REGULAR;
}

/** `bolder` or `lighter` beside text of a weight, as the weight it comes to. */
export function relativeWeight({ word, around }: {
  word: string;
  around: number;
}) {
  const table = word.toLowerCase() === "bolder" ? BOLDER : LIGHTER;
  const [, weight] = table.find(([limit]) => around <= limit) ?? [0, around];
  const isThinner = table === LIGHTER && around < weight;
  return isThinner ? around : weight;
}
