// The properties of browser stylesheets (text-transform, word-break, overflow-wrap,
// user-select, line-clamp, box-sizing) of the CSS part, apart from the entry
// (index.ts) so a window's bundle carries them only when a sheet has one: the
// module a compiled sheet imports then.

export { compatGroups } from "#src/css/translate/shorthand/compat-properties.js";
