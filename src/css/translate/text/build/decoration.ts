import type { ExpansionInput } from "#src/css/translate/engine/property-kit.js";
import { longhand } from "#src/css/translate/shorthand/shorthands.js";
import { LINE_REASON } from "#src/css/translate/unsupported/text-reasons.js";
import type { Declaration } from "#src/css/translate/types.js";
import { textDecorations } from "#src/css/translate/text/text-properties.js";

const NONE = "none";
const CURRENT_COLOR = /(?<![\w-])currentcolor(?![\w(-])/giu;
const DECORATION = /^text-decoration(?:-color)?$/u;
/** The color of the text itself, which WinUI draws its decoration in. */
export const TEXT_COLOR = "-winui-text-color";
// How WinUI draws every line: solid, in the color of the text, as thick as the font says.
const DRAWN: ReadonlySet<string> = new Set(["solid", TEXT_COLOR, "auto", "from-font"]);

/** A decoration in `currentcolor` as one in the color of its text, which needs no color from a rule. */
export function withOwnColor(declaration: Declaration) {
  const isDecoration = DECORATION.test(declaration.property);
  return isDecoration ? {
    ...declaration,
    value: declaration.value.replaceAll(CURRENT_COLOR, TEXT_COLOR)
  } : declaration;
}

/** `text-decoration`: its lines as `text-decoration-line`, with the style, color and thickness WinUI draws them in. */
export function expandDecoration({ declaration, reader }: ExpansionInput) {
  const words = reader.words.map(word => word.toLowerCase()).filter(word => !DRAWN.has(word));
  const unknown = words.find(word => !textDecorations.has(word));
  const isUnknown = unknown !== undefined;
  if (isUnknown) {
    reader.error(`${declaration.property}: ${unknown} has no WinUI meaning (${LINE_REASON})`);
    return [];
  }

  const lines = new Set(words);
  const isMixed = lines.has(NONE) && lines.size > 1;
  const isUnreadable = isMixed || lines.size < words.length;
  if (isUnreadable) {
    reader.expected("none, or underline and line-through, each once");
    return [];
  }

  return [longhand({
    declaration,
    property: "text-decoration-line",
    value: words.length === 0 ? NONE : words.join(" ")
  })];
}
