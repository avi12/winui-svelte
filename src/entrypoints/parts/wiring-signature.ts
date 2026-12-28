import type { Part } from "./define-part.ts";
import { PartRerun } from "./define-part.ts";

// The hot swap numbers what it makes up per module, so adding an import, a
// sibling part or a closure above a part renumbers these and must not count as an edit
const MADE_UP_NAMES = /__vite_ssr_import_\d+__|__winuiScope\d+|__winuiCopy\d+/gu;
const CLOSURE_SITE = /site: "(?:[^"\\]|\\.)*"/gu;
const NUMBER = /\d+/u;

/**
 * The text of a function with the names the hot swap makes up numbered in the
 * order the function reads them, so that two evaluations of the same source
 * give the same text. What it cannot tell is one import traded for another of
 * the same exported name (`default` for `default`).
 *
 * @param source - The function whose text is signed.
 * @returns The text, or an empty string when there is no function.
 */
export function functionSignature(source: ((...args: never[]) => unknown) | undefined) {
  if (source === undefined) {
    return "";
  }

  const numbers = new Map<string, string>();
  return source.toString().replace(CLOSURE_SITE, "site: \"\"").replace(MADE_UP_NAMES, name => {
    const numbered = numbers.get(name) ?? name.replace(NUMBER, String(numbers.size));
    numbers.set(name, numbered);
    return numbered;
  });
}

/**
 * What a part's wiring is: the text of `start`, `stop` and `follows`, the parts it uses
 * and when it may run again. Two parts with the same signature need no restart.
 *
 * @param part - The part.
 * @returns The signature, a string to compare.
 */
export function wiringSignature(part: Part) {
  return JSON.stringify([
    functionSignature(part.start),
    functionSignature(part.stop),
    functionSignature(part.follows),
    part.uses ?? [],
    part.rerun ?? PartRerun.AUTO
  ]);
}
