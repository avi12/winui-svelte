// The text properties of the CSS part that read more than one word: a line height or a
// letter spacing by the font size, and two decoration lines at once. They are apart from
// the entry (index.ts) so a window's bundle carries them only when a sheet has such a
// value: the module a compiled sheet imports then.

export { textLinesGroups } from "#src/css/translate/text/text-lines-properties.js";
