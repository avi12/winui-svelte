import type { Samples } from "#scripts/css/support/sample.ts";
import { sample } from "#scripts/css/support/sample.ts";

const FONT_VALUES = "@font-feature-values Gabriola { @styleset { a: 2; } @stylistic { a: 1; } @swash { a: 1; } @character-variant { a: 1; } @ornaments { a: 1; } @annotation { a: 1; } }";
const SIZED_PARENT = "<button class=\"y\"><text-block class=\"x\" text=\"a\"></text-block></button>";

function alternatesOf(name: string) {
  return sample({ css: `${FONT_VALUES} .x { font-family: Gabriola; font-variant-alternates: ${name}(a); }` });
}

/** Text, fonts, lists and generated content. */
export const TEXT_SAMPLES: Samples = new Map([
  ["css.properties.font", sample({ css: "font: bold 14px / 20px Arial" })],
  ["css.properties.font-weight.number", sample({ css: "font-weight: 650" })],
  ["css.properties.font-weight.bolder", sample({
    css: ".y { font-weight: 400; } .x { font-weight: bolder; }",
    markup: SIZED_PARENT
  })],
  ["css.properties.font-weight.lighter", sample({
    css: ".y { font-weight: 700; } .x { font-weight: lighter; }",
    markup: SIZED_PARENT
  })],
  ["css.properties.font-size.larger", sample({
    css: ".y { font-size: 20px; } .x { font-size: larger; }",
    markup: SIZED_PARENT
  })],
  ["css.properties.font-size.smaller", sample({
    css: ".y { font-size: 20px; } .x { font-size: smaller; }",
    markup: SIZED_PARENT
  })],
  ["css.properties.font-stretch.percentage", sample({ css: "font-stretch: 75%" })],
  ["css.properties.font-style.oblique-angle", sample({ css: "font-style: oblique 10deg" })],
  ["css.properties.font-variant-emoji", sample({ css: "font-variant-emoji: text" })],
  ["css.properties.font-width", sample({ css: "font-width: 75%" })],
  // Judged by what each is for: `none` and `auto` are taken, since they say what WinUI does anyway.
  ["css.properties.font-synthesis", sample({ css: "font-synthesis: none" })],
  ["css.properties.font-synthesis-position", sample({ css: "font-synthesis-position: auto" })],
  ["css.properties.font-synthesis-small-caps", sample({ css: "font-synthesis-small-caps: auto" })],
  ["css.properties.font-synthesis-style", sample({ css: "font-synthesis-style: none" })],
  ["css.properties.font-synthesis-weight", sample({ css: "font-synthesis-weight: none" })],
  ["css.properties.font-palette", sample({ css: "font-palette: dark" })],
  ["css.properties.font-size-adjust", sample({ css: "font-size-adjust: 0.5" })],
  ["css.properties.font-language-override", sample({ css: "font-language-override: \"TRK\"" })],
  ["css.properties.text-align-last", sample({ css: "text-align-last: center" })],
  ["css.properties.text-align.match-parent", sample({
    css: ".y { text-align: center; } .x { text-align: match-parent; }",
    markup: "<rich-text-block class=\"y\"><paragraph class=\"x\"></paragraph></rich-text-block>"
  })],
  ["css.properties.text-autospace", sample({ css: "text-autospace: normal" })],
  ["css.properties.text-combine-upright", sample({ css: "text-combine-upright: all" })],
  ["css.properties.text-decoration-color", sample({ css: "text-decoration-color: red" })],
  ["css.properties.text-decoration-skip-ink", sample({ css: "text-decoration-skip-ink: all" })],
  ["css.properties.text-decoration-style", sample({ css: "text-decoration-style: wavy" })],
  ["css.properties.text-decoration-thickness", sample({ css: "text-decoration-thickness: 2px" })],
  ["css.properties.text-decoration.currentColor", sample({ css: "text-decoration: underline currentColor" })],
  ["css.properties.text-decoration.includes_color-and-style", sample({ css: "text-decoration: underline wavy red" })],
  ["css.properties.text-decoration.includes_thickness", sample({ css: "text-decoration: underline 2px" })],
  ["css.properties.text-emphasis", sample({ css: "text-emphasis: filled dot" })],
  ["css.properties.text-justify", sample({ css: "text-justify: inter-character" })],
  ["css.properties.text-orientation", sample({ css: "text-orientation: upright" })],
  ["css.properties.text-overflow", sample({ css: "text-overflow: ellipsis" })],
  ["css.properties.text-overflow.string", sample({ css: "text-overflow: \"...\"" })],
  ["css.properties.text-rendering", sample({ css: "text-rendering: optimizeSpeed" })],
  ["css.properties.text-shadow", sample({ css: "text-shadow: 1px 1px 2px black" })],
  ["css.properties.text-spacing-trim", sample({ css: "text-spacing-trim: trim-start" })],
  ["css.properties.text-underline-offset", sample({ css: "text-underline-offset: 2px" })],
  ["css.properties.text-underline-position", sample({ css: "text-underline-position: under" })],
  ["css.properties.text-wrap", sample({ css: "text-wrap: nowrap" })],
  ["css.properties.text-wrap-mode", sample({ css: "text-wrap-mode: nowrap" })],
  ["css.properties.text-wrap-style", sample({ css: "text-wrap-style: balance" })],
  ["css.properties.letter-spacing", sample({ css: "letter-spacing: 50" })],
  ["css.properties.line-break", sample({ css: "line-break: strict" })],
  ["css.properties.line-height", sample({ css: "line-height: 20px" })],
  ["css.properties.white-space-collapse", sample({ css: "white-space-collapse: preserve-breaks" })],
  ["css.properties.white-space-trim", sample({ css: "white-space-trim: discard-before" })],
  ["css.properties.word-spacing", sample({ css: "word-spacing: 4px" })],
  ["css.properties.hyphens", sample({ css: "hyphens: auto" })],
  ["css.properties.hyphenate-character", sample({ css: "hyphenate-character: \"=\"" })],
  ["css.properties.hanging-punctuation", sample({ css: "hanging-punctuation: first" })],
  ["css.properties.initial-letter", sample({ css: "initial-letter: 3" })],
  ["css.properties.writing-mode", sample({ css: "writing-mode: vertical-rl" })],
  ["css.properties.unicode-bidi", sample({ css: "unicode-bidi: plaintext" })],
  ["css.properties.direction", sample({ css: "direction: rtl" })],
  ["css.properties.caret-color", sample({ css: "caret-color: red" })],
  ["css.properties.caret-shape", sample({ css: "caret-shape: block" })],
  ["css.properties.appearance", sample({ css: "appearance: none" })],
  ["css.properties.accent-color", sample({ css: "accent-color: red" })],
  ["css.properties.accent-color.currentColor", sample({ css: "color: red; accent-color: currentColor" })],
  ["css.properties.color-scheme.only", sample({ css: "color-scheme: only light" })],
  ["css.properties.font-variant-alternates.styleset", alternatesOf("styleset")],
  ["css.properties.font-variant-alternates.annotation", alternatesOf("annotation")],
  ["css.properties.font-variant-alternates.ornaments", alternatesOf("ornaments")],
  ["css.properties.font-variant-alternates.stylistic", alternatesOf("stylistic")],
  ["css.properties.font-variant-alternates.swash", alternatesOf("swash")],
  ["css.properties.font-variant-alternates.character_variant", alternatesOf("character-variant")],
  ["css.properties.text-box", sample({ css: "text-box: trim-both cap alphabetic" })],
  ["css.properties.text-box.alphabetic", sample({ css: "text-box: trim-end text alphabetic" })],
  ["css.properties.text-box-edge.alphabetic", sample({ css: "text-box-edge: text alphabetic" })],
  ["css.properties.text-box-trim", sample({ css: "text-box-trim: trim-both" })],
  ["css.properties.text-box-edge", sample({ css: "text-box-edge: cap alphabetic" })],
  ["css.types.text-edge", sample({ css: "text-box-edge: cap alphabetic" })],
  ["css.types.text-edge.alphabetic", sample({ css: "text-box-edge: text alphabetic" })],
  ["css.types.text-edge.cap", sample({ css: "text-box-edge: cap alphabetic" })],
  ["css.types.text-edge.ex", sample({ css: "text-box-edge: ex alphabetic" })],
  ["css.types.text-edge.text", sample({ css: "text-box-edge: text" })]
]);
