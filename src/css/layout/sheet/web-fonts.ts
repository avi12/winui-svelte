// The fonts packed as WOFF or WOFF2 of the CSS part, apart from the entry
// (index.ts) so a window's bundle carries DirectWrite's unpacking only when a
// sheet's `@font-face` names one: the module such a compiled sheet imports.

export { registerWebFont } from "#src/fonts/web-fonts/web-font.js";
