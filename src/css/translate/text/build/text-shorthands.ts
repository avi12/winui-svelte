import type { Expansion, ExpansionInput, PropertyGroup } from "#src/css/translate/engine/property-kit.js";
import { longhand } from "#src/css/translate/shorthand/shorthands.js";
import { NORMAL } from "#src/css/translate/text/text-properties.js";
import { asWinuiDoes } from "./as-winui-does.ts";
import { expandDecoration } from "./decoration.ts";
import { expandFontSize, FONT_SIZE } from "./font-size.ts";
import { expandFontStretch, FONT_STRETCH } from "./font-stretch.ts";
import { expandFontStyle } from "./font-style.ts";
import { refusingExpansions } from "./refused-values.ts";
import { expandTextBox } from "./text-box.ts";
import { expandTextWrap, expandWhiteSpace, TEXT_WRAP } from "./wrapping.ts";

const COLOR_SCHEME = "color-scheme";
const ONLY = "only";
const SCHEMES: ReadonlySet<string> = new Set(["light", "dark"]);

// `only` forbids a browser to override the scheme, which WinUI never does; a list of both is the user's choice.
function expandColorScheme({ declaration, reader }: ExpansionInput) {
  const words = reader.words.map(word => word.toLowerCase()).filter(word => word !== ONLY);
  const isBoth = words.length === SCHEMES.size && new Set(words).isSupersetOf(SCHEMES);
  return [longhand({
    declaration,
    property: COLOR_SCHEME,
    value: isBoth ? NORMAL : words.join(" ") || declaration.value
  })];
}

function renamed(property: string) {
  return ({ declaration }: ExpansionInput) => [longhand({
    declaration,
    property,
    value: declaration.value
  })];
}

const textExpansions = new Map<string, Expansion>([
  ...asWinuiDoes,
  ...refusingExpansions,
  [FONT_SIZE, expandFontSize],
  [FONT_STRETCH, expandFontStretch],
  ["font-width", expandFontStretch],
  ["font-style", expandFontStyle],
  ["white-space", expandWhiteSpace],
  [TEXT_WRAP, expandTextWrap],
  ["text-wrap-mode", expandTextWrap],
  ["text-decoration", expandDecoration],
  ["text-box", expandTextBox],
  ["word-wrap", renamed("overflow-wrap")],
  ["-webkit-text-fill-color", renamed("color")],
  [COLOR_SCHEME, expandColorScheme]
]);

/**
 * What the build reads of text and fonts beyond the words the window knows:
 * the keywords, percentages, shorthands and other names of a property, each
 * written as the one form the property table lowers. A window carries none of
 * it, so a `style` attribute takes the plain form only.
 */
export function textShorthandGroups() {
  return [{
    members: [],
    lower: () => [],
    shorthands: textExpansions
  } satisfies PropertyGroup];
}
