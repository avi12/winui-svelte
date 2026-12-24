import type { MediaCondition } from "#src/css/parse/conditions/media.js";
import { mediaMatches } from "#src/css/parse/conditions/media.js";
import { errors, stylesFor, translate } from "#src/css/translate/translate/test-support/fixtures.js";
import assert from "node:assert/strict";
import { test } from "node:test";

// The at-rules a rule can be under, as the data a window checks.

const HALF = "{ .a { opacity: 0.5 } }";

// A condition without the bounds it does not set.
function asked(condition: MediaCondition | undefined) {
  return Object.fromEntries(Object.entries(condition ?? {}).filter(([, value]) => value !== null));
}

function conditionOf(css: string) {
  const { sheet, diagnostics } = translate({ css });
  assert.deepEqual(diagnostics, [], css);
  return sheet.rules.at(-1)?.media;
}

function fits({ css, width }: {
  css: string;
  width: number;
}) {
  const media = conditionOf(css);
  assert.ok(media);
  return mediaMatches({
    media,
    viewport: {
      width,
      height: 100
    }
  });
}

test("strict and chained sizes are bounds of the window, with no query to evaluate", () => {
  const css = `@media (400px < width <= 900px) ${HALF}`;
  assert.equal(conditionOf(css)?.query, undefined);
  assert.deepEqual(
    [400, 400.01, 900, 900.01].map(width => fits({
    css,
    width
  })), [false, true, true, false]
  );
  assert.equal(
    fits({
    css: `@media (width > calc(2 * 50px)) ${HALF}`,
    width: 100
  }), false
  );
  assert.deepEqual(asked(conditionOf(`@media (height: 100px) ${HALF}`)), {
    minHeight: 100,
    maxHeight: 100
  });
});

test("a query that would never hold is an error that says why", () => {
  assert.match(errors(`@media (width > 40em) ${HALF}`).join(), /@media \(width\) is compared with a length, and "40em" is none: write px/u);
  assert.match(errors(`@media (prefers-color-scheme: drak) ${HALF}`).join(), /never holds: the values are light, dark/u);
  assert.match(errors(`@media (width > 1px) and (height > 1px) or (hover) ${HALF}`).join(), /is not a media query/u);
  assert.match(errors("@media print;").join(), /@media print needs a block of rules/u);
});

test("at-rules nest: a rule is under all of the conditions around it", () => {
  assert.deepEqual(asked(conditionOf(`@media (width > 0px) { @media (min-width: 10px) and (max-width: 90px) { .a { @media (min-width: 20px) { opacity: 1 } } } }`)), {
    minWidth: 20,
    maxWidth: 90
  });
  const nested = conditionOf(`@media (hover) { @container card (min-width: 5px) ${HALF} }`);
  assert.equal(nested?.query, "(hover)");
  assert.deepEqual(nested?.every?.map(asked), [{
    minWidth: 5,
    container: "card"
  }]);
});

test("a scheme inside another condition is a query, and its custom properties follow it", () => {
  const { sheet, diagnostics } = translate({ css: "@media (min-width: 10px) { @media (prefers-color-scheme: dark) { .a { --tint: red } } }" });
  assert.deepEqual(diagnostics, []);
  const [rule] = sheet.rules;
  assert.equal(rule?.media?.minWidth, 10);
  assert.deepEqual(rule?.media?.every?.map(asked), [{ query: "(prefers-color-scheme: dark)" }]);
  assert.match(rule?.resourcesXaml ?? "", /Tint/u);
});

test("a dark value under a container query keeps the container's condition", () => {
  const { sheet, diagnostics } = translate({ css: "@container (min-width: 10px) { .a { background-color: light-dark(#ffffff, #000000) } }" });
  assert.deepEqual(diagnostics, []);
  const dark = sheet.rules.at(-1);
  assert.equal(dark?.declarations[0]?.value, "#000000");
  assert.equal(dark?.media?.query, "(prefers-color-scheme: dark)");
  assert.deepEqual(dark?.media?.every?.map(asked), [{
    minWidth: 10,
    container: ""
  }]);
});

test("@custom-media stands for its query, wherever it is declared", () => {
  assert.deepEqual(asked(conditionOf(`@media (--wide) ${HALF}\n@custom-media --wide (width >= 600px);`)), { minWidth: 600 });
  assert.equal(conditionOf(`@custom-media --touch (hover: none), (pointer: coarse);\n@media (--touch) and (width > 1px) ${HALF}`)?.query, "((hover: none) or (pointer: coarse)) and (width > 1px)");
  assert.equal(conditionOf(`@custom-media --paper print;\n@media not (--paper) ${HALF}`)?.query, "not (grid)");
  assert.match(errors(`@media (--narrow) ${HALF}`).join(), /\(--narrow\) is declared by no @custom-media/u);
  assert.match(errors(`@custom-media --a (--b);\n@custom-media --b (--a);\n@media (--a) ${HALF}`).join(), /stands for itself/u);
  assert.match(errors("@custom-media wide;").join(), /takes a dashed name and a media query/u);
});

test("@custom-media of a scheme declares the theme's own values", () => {
  const { sheet, diagnostics } = translate({ css: ":root { --x: red }\n@custom-media --dark (prefers-color-scheme: dark);\n@media (--dark) { :root { --x: blue } }" });
  assert.deepEqual(diagnostics, []);
  assert.match(sheet.resourcesXaml ?? "", /x:Key="Dark"[\s\S]*#0000FF|x:Key="Dark"[\s\S]*blue/iu);
});

test("@supports keeps the rules of what this translation takes, in place", () => {
  const { sheet, diagnostics } = translate({ css: ".a { @supports (opacity: 1) and (not (float: left)) { opacity: 0.5 } color: red }\n@supports (width: 1rem) or selector(::selection) { .b { width: 1rem } }" });
  assert.deepEqual(diagnostics, []);
  assert.deepEqual(sheet.rules.map(({ declarations }) => declarations.map(({ property, at }) => [property, at.line])), [[["opacity", 1], ["color", 1]]]);
  assert.match(errors("@supports display: grid { .a { opacity: 1 } }").join(), /card\.svelte:1:1: @supports display: grid: write a condition and a block/u);
});

test("@supports asks about at-rules and fonts, and an unknown question never holds", () => {
  function isHeld(condition: string) {
    return translate({ css: `@supports ${condition} ${HALF}` }).sheet.rules.length === 1;
  }
  assert.equal(isHeld("at-rule(@container)"), true);
  assert.equal(isHeld("at-rule(@page)"), false);
  assert.equal(isHeld("font-format(truetype)"), true);
  assert.equal(isHeld("font-format(woff2)"), true);
  assert.equal(isHeld("font-format(embedded-opentype)"), false);
  assert.equal(isHeld("font-tech(variations)"), true);
  assert.equal(isHeld("font-tech(color-COLRv1)"), false);
  assert.equal(isHeld("moon(full)"), false);
  assert.equal(isHeld("not moon(full)"), false);
  assert.equal(isHeld("(--anything: at all)"), true);
});

test("a layer's own rules beat those of the layers inside it, and names with dots nest", () => {
  const { sheet, diagnostics } = translate({ css: "@layer a, b.c;\n@layer b { .x { opacity: 0.1 } @layer c { .x { opacity: 0.2 } } }\n@layer a.deep { .x { opacity: 0.3 } }\n@layer a { .x { opacity: 0.4 } }\n@layer { .x { opacity: 0.6 } }" });
  assert.deepEqual(diagnostics, []);
  assert.deepEqual(sheet.rules.map(({ layer }) => layer), [3, 2, 0, 1, 4]);
  assert.match(errors("@layer a, b { .x { opacity: 1 } }").join(), /one name at most and a block/u);
});

test("!important turns the layers around", () => {
  assert.deepEqual(
    stylesFor({
      css: "@layer first { .x { opacity: 0.1 !important; width: 1px } }\n@layer second { .x { opacity: 0.2 !important; width: 2px } }\n.x { opacity: 0.3 !important }",
      facts: {
        elementType: "border",
        classes: ["x"]
      }
    }), [["Opacity", "0.1"], ["Width", "2"]]
  );
});

test("a style query keeps its test, the container's name and the value of :root", () => {
  const css = `:root { --kind: plain }\n@container side style(--kind: card) and style(--size >= 10px) ${HALF}`;
  assert.deepEqual(asked(conditionOf(css))["style"], {
    name: "--kind",
    operator: "=",
    value: "card",
    fallback: "plain"
  });
  assert.deepEqual(conditionOf(css)?.every?.map(({ style }) => style), [{
    name: "--size",
    operator: ">=",
    value: "10px"
  }]);
});

test("a rule keeps the words a style query reads, and a color is a resource as well", () => {
  const { sheet, diagnostics } = translate({ css: `.card { --kind: card; --tint: #ff0000 }\n@container style(--kind: card) and style(--tint) ${HALF}` });
  assert.deepEqual(diagnostics, []);
  assert.deepEqual(sheet.rules[0]?.customs, {
    "--kind": "card",
    "--tint": "#ff0000"
  });
  assert.match(sheet.rules[0]?.resourcesXaml ?? "", /Tint/u);
  assert.doesNotMatch(sheet.rules[0]?.resourcesXaml ?? "", /Kind/u);
});

test("a word no style query reads is still an error, unless @property says it is one", () => {
  assert.match(errors(".card { --kind: card }").join(), /--kind: expected a color or a length/u);
  const { sheet, diagnostics } = translate({ css: "@property --kind { syntax: \"card | note\"; inherits: true; initial-value: card }\n.note { --kind: note }" });
  assert.deepEqual(diagnostics, []);
  assert.deepEqual(sheet.rules[0]?.customs, { "--kind": "note" });
});

test("a style query cannot read a var(), a state or a conditional :root", () => {
  const query = `@container style(--kind: card) ${HALF}`;
  assert.match(errors(`.card { --kind: var(--other) }\n${query}`).join(), /a style query compares what is written/u);
  assert.match(errors(`.card:hover { --kind: card }\n${query}`).join(), /--kind has no WinUI meaning here/u);
  assert.match(errors(`@media (width > 1px) { :root { --kind: card } }\n${query}`).join(), /--kind has no WinUI meaning here/u);
});

test("@container names what it cannot ask", () => {
  assert.match(errors(`@container (color) ${HALF}`).join(), /not a size this library can measure/u);
  assert.match(errors(`@container scroll-state(stuck: middle) ${HALF}`).join(), /write top, bottom, left/u);
  assert.match(errors(`@container style(color: red) ${HALF}`).join(), /a style query reads a custom property/u);
  assert.match(errors(`@container anchored(fallback: flip-block) ${HALF}`).join(), /@container anchored\(\) has no WinUI meaning/u);
});

test("@font-feature-values gives font-variant-alternates its numbers", () => {
  const { sheet, diagnostics } = translate({ css: "@font-feature-values Gabriola, Other { @styleset { fancy: 6 7 } @swash { long: 2 } }\n.a { font-family: Gabriola; font-variant-alternates: styleset(fancy) swash(long) historical-forms }\n.b { font-variant-alternates: styleset(fancy) }" });
  assert.deepEqual(diagnostics, []);
  assert.deepEqual(sheet.rules.map(({ declarations }) => declarations.at(-1)?.value), ["ss06=1 ss07=1 swsh=2 cswh=2 historical-forms", "ss06=1 ss07=1"]);
  assert.match(errors("@font-feature-values Gabriola { @styleset { fancy: 6 } }\n.a { font-family: Arial; font-variant-alternates: styleset(fancy) }").join(), /no @font-feature-values gives Arial this name/u);
  assert.match(errors("@font-feature-values Gabriola { @styleset { fancy: six } }").join(), /write whole numbers/u);
});

test("@keyframes in a condition are the sheet's, and two of one name are an error", () => {
  assert.deepEqual(errors("@media (hover) { @keyframes spin { to { opacity: 0 } } }"), []);
  assert.match(errors("@keyframes spin { to { opacity: 0 } }\n@media (hover) { @keyframes spin { to { opacity: 1 } } }").join(), /@keyframes spin is declared twice/u);
});

test("the at-rules of documents and pages say what to write instead", () => {
  const reasons: readonly (readonly [string, RegExp])[] = [
    ["@charset \"latin1\";", /is read as UTF-8/u],
    ["@namespace url(\"a\");", /@namespace has no WinUI meaning/u],
    ["@view-transition { navigation: auto }", /view-transition-name/u],
    ["@counter-style a { system: cyclic }", /draws no list markers/u],
    ["@font-palette-values --a { font-family: A }", /first palette/u],
    [".a { @apply --b; }", /@apply has no WinUI meaning/u],
    ["@moon { .a { opacity: 1 } }", /@moon has no WinUI meaning \(CSS has no at-rule of this name\)/u]
  ];
  for (const [css, reason] of reasons) {
    assert.match(errors(css).join(), reason);
  }

  assert.deepEqual(errors("@charset \"utf-8\";"), []);
});
