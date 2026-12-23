import type { Samples } from "#scripts/css/support/sample.ts";
import { sample } from "#scripts/css/support/sample.ts";

/** Text, fonts, lists and generated content. */
export const TEXT_SAMPLES: Samples = new Map([
  ["css.properties.font", sample({ css: "font: bold 14px / 20px Arial" })],
  ["css.properties.font-weight.number", sample({ css: "font-weight: 650" })],
  ["css.properties.font-stretch.percentage", sample({ css: "font-stretch: 75%" })],
  ["css.properties.font-style.oblique-angle", sample({ css: "font-style: oblique 10deg" })],
  ["css.properties.text-decoration.includes_color-and-style", sample({ css: "text-decoration: underline wavy red" })],
  ["css.properties.text-decoration.includes_thickness", sample({ css: "text-decoration: underline 2px" })],
  ["css.properties.text-overflow.string", sample({ css: "text-overflow: \"...\"" })],
  ["css.properties.letter-spacing", sample({ css: "letter-spacing: 50" })],
  ["css.properties.font-variant-alternates.styleset", sample({ css: "font-variant-alternates: styleset(a)" })],
  ["css.properties.font-variant-alternates.annotation", sample({ css: "font-variant-alternates: annotation(a)" })],
  ["css.properties.font-variant-alternates.ornaments", sample({ css: "font-variant-alternates: ornaments(a)" })],
  ["css.properties.font-variant-alternates.stylistic", sample({ css: "font-variant-alternates: stylistic(a)" })],
  ["css.properties.font-variant-alternates.swash", sample({ css: "font-variant-alternates: swash(a)" })],
  ["css.properties.font-variant-alternates.character_variant", sample({ css: "font-variant-alternates: character-variant(a)" })],
  ["css.properties.text-box", sample({ css: "text-box: trim-both cap alphabetic" })],
  ["css.properties.line-height", sample({ css: "line-height: 20px" })],
  ["css.types.text-edge", sample({ css: "text-box-edge: cap alphabetic" })],
  ["css.types.text-edge.alphabetic", sample({ css: "text-box-edge: text alphabetic" })],
  ["css.types.text-edge.cap", sample({ css: "text-box-edge: cap alphabetic" })],
  ["css.types.text-edge.ex", sample({ css: "text-box-edge: ex alphabetic" })],
  ["css.types.text-edge.text", sample({ css: "text-box-edge: text" })]
]);
