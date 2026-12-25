import type { Part } from "./define-part.ts";
import { PartRerun } from "./define-part.ts";

// The hot swap numbers what it makes up per module, so adding an import, a
// sibling part or a closure above a part renumbers these and must not count as an edit
const MADE_UP_NAMES = [
  [/__vite_ssr_import_\d+__/gu, "__import__"],
  [/__winuiScope\d+/gu, "__scope__"],
  [/__winuiCopy\d+/gu, "__copy__"],
  [/site: "(?:[^"\\]|\\.)*"/gu, "site: \"\""]
] as const;

/**
 * The text of a function with the names the hot swap makes up taken out, so
 * that two evaluations of the same source give the same text.
 *
 * @param source - The function whose text is signed.
 * @returns The text, or an empty string when there is no function.
 */
export function functionSignature(source: ((...args: never[]) => unknown) | undefined) {
  if (source === undefined) {
    return "";
  }

  let text = source.toString();
  for (const [pattern, replacement] of MADE_UP_NAMES) {
    text = text.replace(pattern, replacement);
  }

  return text;
}

/**
 * What a part's wiring is: the text of `start` and `stop`, the parts it uses
 * and when it may run again. Two parts with the same signature need no restart.
 *
 * @param part - The part.
 * @returns The signature, a string to compare.
 */
export function wiringSignature(part: Part) {
  return JSON.stringify([
    functionSignature(part.start),
    functionSignature(part.stop),
    part.uses ?? [],
    part.rerun ?? PartRerun.AUTO
  ]);
}
