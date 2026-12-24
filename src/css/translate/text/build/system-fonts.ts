import { fontSizeOfResource } from "./type-steps.ts";

/** The family resource of every WinUI control, which follows the language of the text. */
export const SYSTEM_FONT_FAMILY = "var(--content-control-theme-font-family)";

const BODY = "--body-text-block-font-size";
const CAPTION = "--caption-text-block-font-size";

// CSS's system fonts as WinUI sets the same text: a button, a menu and a dialog in Body, a status or a note in Caption.
const SYSTEM_FONTS: ReadonlyMap<string, string> = new Map([
  ["caption", BODY],
  ["icon", CAPTION],
  ["menu", BODY],
  ["message-box", BODY],
  ["small-caption", CAPTION],
  ["status-bar", CAPTION]
]);

/** The font size resource of a system font keyword of `font`, or undefined for any other word. */
export function systemFontResource(word: string) {
  return SYSTEM_FONTS.get(word.toLowerCase());
}

/** The px of a system font keyword, or null for any other word. */
export function systemFontSize(word: string) {
  const resource = systemFontResource(word);
  return resource === undefined ? null : fontSizeOfResource(resource);
}
