import type { Expansion, ExpansionInput } from "#src/css/translate/engine/property-kit.js";
import { TEXT_COLOR } from "./decoration.ts";

// The values that say what WinUI does by itself, by property: they need nothing
// in the window, and any other value of the property has no WinUI meaning.
const AS_WINUI_DOES: readonly (readonly [string, readonly string[]])[] = [
  ["hanging-punctuation", ["none"]],
  ["text-align-last", ["auto"]],
  ["text-justify", ["auto", "inter-word"]],
  ["text-decoration-style", ["solid"]],
  ["text-decoration-color", [TEXT_COLOR]],
  ["text-decoration-thickness", ["auto", "from-font"]],
  ["text-decoration-skip-ink", ["auto", "none"]],
  ["text-underline-offset", ["auto"]],
  ["text-underline-position", ["auto", "from-font"]],
  ["text-emphasis", ["none"]],
  ["text-shadow", ["none"]],
  ["text-rendering", ["auto", "optimizelegibility"]],
  ["text-wrap-style", ["auto", "stable"]],
  ["text-autospace", ["no-autospace"]],
  ["text-spacing-trim", ["space-all"]],
  ["text-combine-upright", ["none"]],
  ["text-orientation", ["mixed"]],
  ["white-space-collapse", ["collapse", "preserve"]],
  ["white-space-trim", ["none"]],
  ["line-break", ["auto"]],
  ["writing-mode", ["horizontal-tb"]],
  ["word-spacing", ["normal", "0", "0px"]],
  ["font-synthesis", ["weight style", "style weight"]],
  ["font-synthesis-weight", ["auto"]],
  ["font-synthesis-style", ["auto"]],
  ["font-synthesis-small-caps", ["none"]],
  ["font-synthesis-position", ["none"]],
  ["font-palette", ["normal"]],
  ["font-size-adjust", ["none"]],
  ["font-language-override", ["normal"]],
  ["initial-letter", ["normal"]],
  ["caret-color", ["auto"]],
  ["caret-shape", ["auto"]],
  ["accent-color", ["auto"]],
  ["appearance", ["auto"]]
];

function expansionOf(values: readonly string[]) {
  return ({ declaration, reader }: ExpansionInput) => {
    const isAsDrawn = values.includes(reader.words.join(" ").toLowerCase());
    return isAsDrawn ? [] : [declaration];
  };
}

/** The properties WinUI has no setting for, whose values say what it does anyway: those are taken, and the others stay for the reasons to refuse. */
export const asWinuiDoes = new Map<string, Expansion>(AS_WINUI_DOES.map(([property, values]) => [property, expansionOf(values)]));
