import { resourceNameOf } from "#src/css/runtime/sheets/resources.js";
import { lower } from "#src/css/translate/properties/test-support/fixtures.js";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { z } from "zod";
import { typeRampSteps } from "./type-steps.ts";

// What the build reads of text and fonts, as the WinUI properties it comes to.

// What each resource of generic.xaml holds, as `scripts/css/winui-values.ts` exported it.
const VALUES_FILE = path.resolve(import.meta.dirname, "../../../../../scripts/css/winui-values.g.json");
const heldValues = z.record(z.string(), z.string()).parse(JSON.parse(readFileSync(VALUES_FILE, "utf8")));

type Setters = readonly (readonly [string, string])[];

const lineHeight = (height: string) => [["LineHeight", height], ["LineStackingStrategy", "BlockLineHeight"]] as const;

const TAKEN: readonly (readonly [string, Setters])[] = [
  // Sizes: the browsers' table for a medium of WinUI's 14px.
  ["font-size: xx-small", [["FontSize", "9"]]],
  ["font-size: medium", [["FontSize", "14"]]],
  ["font-size: XXX-Large", [["FontSize", "42"]]],
  ["font-size: 20px; line-height: 1.5", [["FontSize", "20"], ...lineHeight("30")]],
  ["font-size: large; line-height: 1.3", [["FontSize", "17"], ...lineHeight("22.1")]],
  ["font-size: 20px; line-height: 24px", [["FontSize", "20"], ...lineHeight("24")]],
  ["font-size: 20px; letter-spacing: 1px", [["FontSize", "20"], ["CharacterSpacing", "50"]]],
  ["font-size: 14px; letter-spacing: -0.5px", [["FontSize", "14"], ["CharacterSpacing", "-36"]]],
  ["letter-spacing: 50", [["CharacterSpacing", "50"]]],
  ["letter-spacing: 0", [["CharacterSpacing", "0"]]],
  // Widths and slants
  ["font-stretch: 75%", [["FontStretch", "Condensed"]]],
  ["font-stretch: 120%", [["FontStretch", "Expanded"]]],
  ["font-width: semi-expanded", [["FontStretch", "SemiExpanded"]]],
  ["font-style: oblique", [["FontStyle", "Oblique"]]],
  ["font-style: oblique 0deg", [["FontStyle", "Normal"]]],
  // Wrapping
  ["white-space: normal", [["TextWrapping", "Wrap"]]],
  ["white-space: pre", [["TextWrapping", "NoWrap"]]],
  ["white-space: pre-wrap", [["TextWrapping", "Wrap"]]],
  ["white-space: preserve nowrap", [["TextWrapping", "NoWrap"]]],
  ["white-space: nowrap; text-wrap: wrap", [["TextWrapping", "Wrap"]]],
  ["text-wrap: wrap; white-space: nowrap", [["TextWrapping", "NoWrap"]]],
  ["text-wrap: nowrap auto", [["TextWrapping", "NoWrap"]]],
  ["text-wrap: stable", [["TextWrapping", "Wrap"]]],
  ["text-wrap-mode: nowrap", [["TextWrapping", "NoWrap"]]],
  ["text-wrap-style: stable", []],
  ["white-space-collapse: preserve", []],
  ["word-wrap: break-word", [["TextWrapping", "Wrap"]]],
  // Decorations
  ["text-decoration: underline", [["TextDecorations", "Underline"]]],
  ["text-decoration: line-through underline", [["TextDecorations", "Strikethrough,Underline"]]],
  ["text-decoration: underline solid currentcolor from-font", [["TextDecorations", "Underline"]]],
  ["text-decoration: currentColor", [["TextDecorations", "None"]]],
  ["text-decoration-line: underline line-through", [["TextDecorations", "Underline,Strikethrough"]]],
  ["text-decoration-color: currentcolor", []],
  // The box around the letters
  ["text-box: trim-both cap alphabetic", [["TextLineBounds", "Tight"]]],
  ["text-box: cap alphabetic", [["TextLineBounds", "Tight"]]],
  ["text-box: trim-start cap alphabetic", [["TextLineBounds", "TrimToCapHeight"]]],
  ["text-box: trim-end cap alphabetic", [["TextLineBounds", "TrimToBaseline"]]],
  ["text-box: trim-both", [["TextLineBounds", "Full"]]],
  ["text-box: normal", [["TextLineBounds", "Full"]]],
  // Other names
  ["-webkit-text-fill-color: red", [["Foreground", "#FF0000"]]],
  ["color-scheme: only dark", [["RequestedTheme", "Dark"]]],
  ["color-scheme: light dark", [["RequestedTheme", "Default"]]],
  ["color-scheme: normal", [["RequestedTheme", "Default"]]],
  // What WinUI does anyway sets nothing
  ["font-synthesis: weight style; text-justify: auto; text-shadow: none; writing-mode: horizontal-tb", []]
];

for (const [declarations, expected] of TAKEN) {
  test(declarations, () => {
    const result = lower({
      elementType: null,
      declarations
    });
    assert.deepEqual(result.errors, []);
    assert.deepEqual(result.setters, expected);
  });
}

const REFUSED: readonly (readonly [string, RegExp])[] = [
  ["line-height: 1.5", /line-height 1\.5: a multiple of the font size .* write font-size in this rule too/u],
  ["letter-spacing: 1px", /letter-spacing: .* px beside a font-size in px .* found "1px"/u],
  ["font-size: var(--control-content-theme-font-size); line-height: 2", /a multiple of the font size/u],
  ["font-size: larger", /found "larger"/u],
  ["font-style: oblique -5deg", /font-style: expected a single value/u],
  ["font: 14pxx Arial", /font: expected \[style\]/u],
  ["font: heavy 14px Arial", /font: expected \[style\].* found "heavy"/u],
  ["white-space: pre-line", /white-space: expected one of normal, nowrap, pre, pre-wrap/u],
  ["white-space: wrap nowrap", /found "wrap nowrap"|a single value/u],
  ["text-wrap: balance", /text-wrap: expected one of/u],
  ["text-decoration: underline wavy", /text-decoration: wavy has no WinUI meaning/u],
  ["text-decoration: underline 2px", /text-decoration: 2px has no WinUI meaning/u],
  ["text-decoration: none underline", /each once/u],
  ["text-decoration: underline underline", /each once/u],
  ["text-box: trim-both ex alphabetic", /text-box-edge: expected auto, or text or cap/u],
  ["text-box-trim: trim-all", /text-box-trim: expected one of none, trim-start, trim-end, trim-both/u],
  ["text-overflow: \"--\"", /text-overflow: "--" has no WinUI meaning \(WinUI ends a cut text/u],
  ["text-size-adjust: 80%", /text-size-adjust: 80% has no WinUI meaning/u],
  ["color-scheme: only", /color-scheme: expected one of/u],
  ["text-align-last: center", /text-align-last has no WinUI meaning \(WinUI aligns every line/u]
];

for (const [declarations, message] of REFUSED) {
  test(`${declarations} is refused`, () => {
    assert.match(
      lower({
        elementType: null,
        declarations
      }).errors.join(), message
    );
  });
}

test("an oblique with an angle is Oblique, and says the angle is not read", () => {
  const { setters, errors, warnings } = lower({
    elementType: null,
    declarations: "font-style: oblique 12deg"
  });
  assert.deepEqual(errors, []);
  assert.deepEqual(setters, [["FontStyle", "Oblique"]]);
  assert.match(warnings.join(), /font-style: WinUI slants an oblique text at its own angle, so 12deg is not read/u);
});

test("a trimmed text warns where WinUI trims none of its lines, or each of several", () => {
  const [ofHeight, ofLines, plain] = ["line-height: 20px", "text-wrap: wrap", "text-wrap: nowrap"].map(more => lower({
    elementType: null,
    declarations: `text-box: trim-both cap alphabetic; ${more}`
  }).warnings.join());
  assert.match(ofHeight ?? "", /only lines of normal height, so line-height: 20px keeps them whole/u);
  assert.match(ofLines ?? "", /the lines of one that wraps touch/u);
  assert.equal(plain, "");
});

function setterMap(declarations: string) {
  const { setters, errors } = lower({
    elementType: null,
    declarations
  });
  assert.deepEqual(errors, []);
  return Object.fromEntries(setters);
}

test("the font shorthand reads a style, small capitals, a weight and a width before the size, and spaces around the slash", () => {
  assert.deepEqual(setterMap("font: italic small-caps 600 condensed 20px / 1.5 Georgia, serif"), {
    FontStyle: "Italic",
    "Typography.Capitals": "SmallCaps",
    FontWeight: "SemiBold",
    FontStretch: "Condensed",
    FontSize: "20",
    LineHeight: "30",
    LineStackingStrategy: "BlockLineHeight",
    FontFamily: "Georgia, Cambria"
  });
});

test("the font shorthand puts a style and a weight it leaves out back to normal", () => {
  assert.deepEqual(setterMap("font-weight: 700; font-style: italic; font: large Arial"), {
    FontStyle: "Normal",
    FontWeight: "Normal",
    FontSize: "17",
    FontFamily: "Arial"
  });
});

test("a system font is WinUI's font for that text", () => {
  const sizes = Object.entries({
    caption: "Body",
    menu: "Body",
    "message-box": "Body",
    icon: "Caption",
    "small-caption": "Caption",
    "status-bar": "Caption"
  });
  for (const [keyword, step] of sizes) {
    assert.deepEqual(setterMap(`font: ${keyword}`), {
      FontStyle: "Normal",
      FontWeight: "Normal",
      FontSize: `{ThemeResource ${step}TextBlockFontSize}`,
      FontFamily: "{ThemeResource ContentControlThemeFontFamily}"
    }, keyword);
  }
});

test("a line height beside a step of the type ramp is worked out from what WinUI's resource holds", () => {
  assert.equal(setterMap("font: var(--type-title); line-height: 1.5")["LineHeight"], "42");
  for (const { size, pixels } of typeRampSteps()) {
    assert.equal(heldValues[resourceNameOf(size)], `${pixels}px`, size);
  }
});

test("text-shadow is a drop shadow of the letters, before the filters of the same rule", () => {
  const { writes, errors } = lower({
    elementType: null,
    declarations: "filter: blur(2px); text-shadow: red 1px 2px 3px"
  });
  assert.deepEqual(errors, []);
  assert.deepEqual(JSON.parse(writes[0]?.[1] ?? "").filter, [
    {
      kind: "shadow",
      x: 1,
      y: 2,
      radius: 3,
      color: "#FF0000"
    },
    {
      kind: "blur",
      radius: 2
    }
  ]);
  assert.match(
    lower({
      elementType: null,
      declarations: "text-shadow: 1px 1px red, 2px 2px blue"
    }).errors.join(), /WinUI draws one shadow under a text/u
  );
});
