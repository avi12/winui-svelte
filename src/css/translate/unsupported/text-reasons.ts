import type { UnsupportedArea } from "./area.ts";

const RUBY = "WinUI has no ruby layout; stack a small <text-block> over the base text";
const MATH = "WinUI has no layout of mathematics";
const SVG_TEXT = "it places SVG text; place a <text-block> with align-self and margin";
const LIST = "WinUI has no list markers; write the marker as text beside the item, with the index of its {#each}";
const COUNTER = "WinUI counts nothing for a style; write the number with the index of the {#each}";
const VERTICAL = "WinUI lays text out in rows only; turn the element with rotate: 90deg";
/** Why a decoration is a plain line. */
export const LINE_REASON = "WinUI draws a line where the font says and as thick as it says, through the letters; for another, put the text in a <border> with a border-bottom";
const CARET = "WinUI draws the caret itself, in the text color and at the width the user sets in Windows, with no brush or shape to set";
const TEXT_OUTLINE = "WinUI text has no outline; draw it with strokeText() on a <Canvas2D> (winui-svelte/win2d/context-2d)";
const EMPHASIS = "WinUI has no emphasis marks; make the text bold, or stack a small <text-block> over it";
const HYPHENATION = "WinUI hyphenates nothing; a soft hyphen (U+00AD) in the text lets a word break there, with no hyphen drawn";
const SYNTHESIS = "WinUI slants and thickens a font that has no such face by itself, and nothing turns it off; name a family that has the face";
const PRINT = "it is about printing, which draws what the app hands to the printer";
const SPEECH = "a screen reader chooses how to read; set the element's automationName prop to words that read as they should";

/** Text, fonts, lists and generated content. */
export const TEXT_REASONS: UnsupportedArea = {
  properties: [
    {
      names: ["content"],
      reason: "WinUI has no generated content; write the text in the markup"
    },
    {
      names: ["quotes"],
      reason: "WinUI has no generated content; write the quotation marks in the text"
    },
    {
      names: ["counter-increment", "counter-reset", "counter-set"],
      reason: COUNTER
    },
    {
      names: ["list-style", "list-style-type", "list-style-image", "list-style-position"],
      reason: LIST
    },
    {
      names: ["caret-color", "caret-shape", "caret-animation", "caret"],
      reason: CARET
    },
    {
      names: ["font-variation-settings"],
      reason: "WinUI has no API for a variable font's axes; name a named instance in font-family (\"Segoe UI Variable Display\"), set the weight with font-weight and the width with font-stretch, and WinUI applies the optical size from the font size"
    },
    {
      names: ["font-synthesis", "font-synthesis-weight", "font-synthesis-style"],
      reason: SYNTHESIS
    },
    {
      names: ["font-synthesis-small-caps", "font-synthesis-position"],
      reason: "WinUI draws small capitals and raised figures only from the font's own glyphs; name a family that has them"
    },
    {
      names: ["font-palette"],
      reason: "WinUI draws a text in the first palette of a color font; a <glyphs> element takes another with its colorFontPaletteIndex prop"
    },
    {
      names: ["font-size-adjust"],
      reason: "WinUI has no size by the height of the letters; set the font-size that suits the family"
    },
    {
      names: ["font-language-override"],
      reason: "WinUI picks the glyphs of a language from the element's language prop; set that"
    },
    {
      names: ["accent-color"],
      reason: "a control reads its accent once, as its template is made; set accent-color in a <style> rule without a state such as :hover"
    },
    {
      names: ["appearance"],
      reason: "a WinUI control draws itself from its template; override the resources it reads (--button-background: transparent), or build the look from a <border>"
    },
    {
      names: ["text-shadow"],
      reason: "WinUI draws one shadow under a text, written as x y blur color (1px 1px 2px black); stack text blocks for several"
    },
    {
      names: ["text-emphasis", "text-emphasis-color", "text-emphasis-position", "text-emphasis-style"],
      reason: EMPHASIS
    },
    {
      names: ["text-decoration-color", "text-decoration-style", "text-decoration-thickness", "text-decoration-inset", "text-decoration-skip", "text-decoration-skip-ink", "text-decoration-skip-spaces", "text-underline-offset", "text-underline-position"],
      reason: LINE_REASON
    },
    {
      names: ["text-align-last"],
      reason: "WinUI aligns every line the same way, and leaves the last one of a justified text at the start; put the last line in a <text-block> of its own"
    },
    {
      names: ["text-justify"],
      reason: "WinUI justifies a text by the spaces between its words only"
    },
    {
      names: ["text-wrap-style"],
      reason: "WinUI fills each line before it starts the next; narrow the text with max-width to even its lines out"
    },
    {
      names: ["text-autospace", "text-spacing-trim", "word-spacing"],
      reason: "WinUI spaces every letter alike (letter-spacing); add the spaces to the text"
    },
    {
      names: ["text-combine-upright", "text-orientation", "writing-mode", "glyph-orientation-vertical"],
      reason: VERTICAL
    },
    {
      names: ["text-anchor", "dominant-baseline", "alignment-baseline", "baseline-source"],
      reason: SVG_TEXT
    },
    {
      names: ["baseline-shift"],
      reason: "WinUI raises and lowers text only with the font's own glyphs; write font-variant-position: super or sub"
    },
    {
      names: ["text-fit"],
      reason: "WinUI fits no text to a width; put the <text-block> in a <viewbox>, which scales it"
    },
    {
      names: ["text-rendering"],
      reason: "WinUI always draws text with its kerning and ligatures; turn them off with font-kerning: none and font-variant-ligatures: none"
    },
    {
      names: ["white-space-collapse"],
      reason: "WinUI keeps every space and line break of a text prop; take them out in the script"
    },
    {
      names: ["white-space-trim"],
      reason: "WinUI keeps every space and line break of a text prop; trim it in the script"
    },
    {
      names: ["line-break"],
      reason: "WinUI breaks lines by the rules of the text's language, with no strictness to set; put a word joiner (U+2060) where a line must not break"
    },
    {
      names: ["wrap-inside"],
      reason: "WinUI breaks a line wherever it is full; put no-break spaces (U+00A0) between the words to keep together"
    },
    {
      names: ["hyphens", "hyphenate-character", "hyphenate-limit-chars", "hyphenate-limit-lines", "hyphenate-limit-last", "hyphenate-limit-zone"],
      reason: HYPHENATION
    },
    {
      names: ["hanging-punctuation"],
      reason: "WinUI hangs no punctuation out of a text; its opticalMarginAlignment prop trims only the space beside the first letter"
    },
    {
      names: ["tab-size", "-moz-tab-size"],
      reason: "WinUI has one width of tab; write the spaces, or put the columns in a <grid>"
    },
    {
      names: ["initial-letter", "initial-letter-align"],
      reason: "WinUI wraps no lines around a letter; give the first letter a <run> of its own with a larger fontSize prop"
    },
    {
      names: ["-webkit-text-stroke", "-webkit-text-stroke-color", "-webkit-text-stroke-width"],
      reason: TEXT_OUTLINE
    },
    {
      names: ["ruby-align", "ruby-merge", "ruby-overhang", "ruby-position"],
      reason: RUBY
    },
    {
      names: ["math-depth", "math-shift", "math-style"],
      reason: MATH
    },
    {
      names: ["speak", "speak-as"],
      reason: SPEECH
    },
    {
      names: ["print-color-adjust", "color-adjust"],
      reason: PRINT
    },
    {
      names: ["ime-mode"],
      reason: "WinUI chooses the input method by what a field is for; set its inputScope prop"
    }
  ],
  values: [
    {
      properties: ["font-size", "font"],
      values: ["smaller", "larger"],
      reason: "it steps from the size around the element, which no rule of this component gives in px; write the size"
    },
    {
      properties: ["font-size"],
      values: ["math"],
      reason: MATH
    },
    {
      properties: ["font-weight", "font"],
      values: ["bolder", "lighter"],
      reason: "it steps from the weight around the element, which no rule of this component gives; write the weight, such as 700"
    },
    {
      properties: ["font-optical-sizing"],
      values: ["none"],
      reason: "WinUI applies a variable font's optical size from the font size, and nothing turns it off; name an instance in font-family (\"Segoe UI Variable Text\")"
    },
    {
      properties: ["font-variant-emoji"],
      values: ["unicode"],
      reason: "WinUI has one form for a whole text; write emoji or text"
    },
    {
      properties: ["font-variant-alternates", "font-variant"],
      values: ["stylistic(", "styleset(", "character-variant(", "swash(", "ornaments(", "annotation("],
      reason: "it names an entry of @font-feature-values this stylesheet does not have; write the feature in font-feature-settings (\"ss02\", \"salt\" 2, \"swsh\" 1)"
    },
    {
      properties: ["text-align"],
      values: ["match-parent"],
      reason: "WinUI passes no alignment down, and no rule of this component gives the element around one; write the alignment"
    },
    {
      properties: ["text-decoration", "text-decoration-line"],
      values: ["overline"],
      reason: "WinUI draws a line under or through a text only; put the text in a <border> with a border-top"
    },
    {
      properties: ["text-decoration", "text-decoration-line"],
      values: ["blink", "spelling-error", "grammar-error"],
      reason: "WinUI draws a line under or through a text only; a <text-box> marks spelling with its isSpellCheckEnabled prop"
    },
    {
      properties: ["text-decoration"],
      values: ["wavy", "dotted", "dashed", "double"],
      reason: LINE_REASON
    },
    {
      properties: ["accent-color"],
      values: ["currentcolor"],
      reason: "it is the color of the same element, which this rule does not set; write color in it too, or the color itself"
    },
    {
      properties: ["text-indent"],
      values: ["hanging", "each-line"],
      reason: "WinUI indents the first line of a paragraph only; for a hanging indent, give the text a padding-left and a negative text-indent"
    },
    {
      properties: ["text-wrap"],
      values: ["balance", "pretty"],
      reason: "WinUI fills each line before it starts the next; write wrap, and narrow the text with max-width to even its lines out"
    },
    {
      properties: ["white-space"],
      values: ["pre-line", "preserve-breaks", "preserve-spaces"],
      reason: "WinUI keeps every space and line break of a text prop, or none between tags; write pre-wrap and take the rest out in the script"
    },
    {
      properties: ["white-space"],
      values: ["break-spaces"],
      reason: "WinUI lets the spaces at the end of a line hang; write pre-wrap"
    },
    {
      properties: ["word-break"],
      values: ["auto-phrase"],
      reason: "WinUI finds no phrases in a text; write normal, and put a zero-width space (U+200B) where a line may break"
    },
    {
      properties: ["text-transform"],
      values: ["math-auto"],
      reason: MATH
    },
    {
      properties: ["text-box-edge", "text-box"],
      values: ["ex", "ideographic", "ideographic-ink"],
      reason: "WinUI trims a text to its capitals (cap) and to its baseline (alphabetic) only"
    },
    {
      properties: ["unicode-bidi"],
      values: ["embed", "isolate", "bidi-override", "isolate-override"],
      reason: "WinUI has no level of direction inside a text; write plaintext to read it from the letters, or give a <run> its own flowDirection prop"
    },
    {
      properties: ["forced-color-adjust"],
      values: ["preserve-parent-color"],
      reason: "WinUI adjusts an element for high contrast or leaves it; write auto or none"
    }
  ]
};
