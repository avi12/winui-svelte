// The text and control properties of the CSS part that are one word or one length
// (`font-stretch`, `direction`, `text-indent`, `text-box-trim`, `forced-color-adjust`,
// `tab-index`...), apart from the entry (index.ts) so a window's bundle carries their
// parser only when a sheet uses one: the module a compiled sheet imports when it has one.

export { controlGroups } from "#src/css/translate/text/text-control-properties.js";
