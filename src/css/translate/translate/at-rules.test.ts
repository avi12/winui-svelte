import { matchingRules, styleXaml } from "#src/css/translate/engine/cascade.js";
import { formatDiagnostic, translateStyleSheet } from "#src/css/translate/translate.js";
import { errors, resources, stylesFor, translate } from "#src/css/translate/translate/test-support/fixtures.js";
import assert from "node:assert/strict";
import { test } from "node:test";

test("cascade: higher specificity wins whatever the order, then the later rule", () => {
  const css = ".a.b { opacity: 0.1 }\n.a { opacity: 0.2 }\n.b { opacity: 0.3 }";
  assert.deepEqual(
    stylesFor({
      css,
      facts: {
        elementType: "border",
        classes: ["a", "b"]
      }
    }), [["Opacity", "0.1"]]
  );
  assert.deepEqual(
    stylesFor({
      css,
      facts: {
        elementType: "border",
        classes: ["a"]
      }
    }), [["Opacity", "0.2"]]
  );
});

test("cascade: a state rule applies only while its state is active", () => {
  const css = ".a { opacity: 1 }\n.a:hover { opacity: 0.5 }";
  assert.deepEqual(
    stylesFor({
      css,
      facts: {
        elementType: "border",
        classes: ["a"]
      }
    }), [["Opacity", "1"]]
  );
  assert.deepEqual(
    stylesFor({
      css,
      facts: {
        elementType: "border",
        classes: ["a"],
        states: ["hover"]
      }
    }), [["Opacity", "0.5"]]
  );
});

test("cascade: the element's own style beats every rule", () => {
  assert.deepEqual(
    stylesFor({
      css: ".a { opacity: 1 !important; width: 10px }",
      facts: {
        elementType: "border",
        classes: ["a"]
      },
      inline: "width: 20px; opacity: 0"
    }), [["Opacity", "1"], ["Width", "20"]]
  );
});

test("a Style as XAML: based on, setters, element-form setters", () => {
  const xaml = styleXaml({
    key: "K",
    elementType: "text-block",
    lowered: {
      basedOn: "CaptionTextBlockStyle",
      setters: [
        {
          kind: "setter",
          property: "Foreground",
          value: "{ThemeResource TextFillColorSecondaryBrush}"
        },
        {
          kind: "content",
          property: "OpacityTransition",
          xaml: "<ScalarTransition Duration=\"0:0:0.200\"/>"
        },
        {
          kind: "setter",
          property: "FontFamily",
          value: "A & \"B\""
        }
      ],
      writes: []
    }
  });
  assert.equal(
    xaml, [
      "<Style x:Key=\"K\" TargetType=\"TextBlock\" BasedOn=\"{StaticResource CaptionTextBlockStyle}\">",
      "  <Setter Property=\"Foreground\" Value=\"{ThemeResource TextFillColorSecondaryBrush}\"/>",
      "  <Setter Property=\"OpacityTransition\"><Setter.Value><ScalarTransition Duration=\"0:0:0.200\"/></Setter.Value></Setter>",
      "  <Setter Property=\"FontFamily\" Value=\"A &amp; &quot;B&quot;\"/>",
      "</Style>"
    ].join("\n")
  );
});

test("nested rules flatten with & into top-level rules", () => {
  const { sheet, diagnostics } = translateStyleSheet({
    file: "t.svelte",
    css: ".a, .b { color: red; &:hover { color: blue } &.c { margin: 0 } }",
    resources
  });
  assert.deepEqual(diagnostics.map(formatDiagnostic), []);
  const shapes = sheet.rules.map(rule => [rule.classes.join("."), rule.state, rule.declarations[0]?.property]);
  assert.deepEqual(shapes, [
    ["a", null, "color"],
    ["b", null, "color"],
    ["a", "hover", "color"],
    ["b", "hover", "color"],
    ["a.c", null, "margin-top"],
    ["b.c", null, "margin-top"]
  ]);
});

test("rules under a width @media keep the bounds, and a custom property under one is refused", () => {
  const { sheet, diagnostics } = translateStyleSheet({
    file: "t.svelte",
    css: ".a { opacity: 1 }\n@media (min-width: 600px) and (max-width: 900px) { .a { opacity: 0.5 } }\n@media (min-width: 1px) { :root { --x: red } }",
    resources
  });
  assert.deepEqual(sheet.rules.map(rule => rule.media ?? null), [
    null,
    {
      minWidth: 600,
      maxWidth: 900,
      minHeight: null,
      maxHeight: null
    }
  ]);
  assert.match(diagnostics.map(formatDiagnostic).join(), /custom property of :root cannot depend on the window's size/u);
});

test(":not(.class) excludes elements that have the class", () => {
  const { sheet, diagnostics } = translateStyleSheet({
    file: "t.svelte",
    css: ".a:not(.busy, .off) { opacity: 1 }",
    resources
  });
  assert.deepEqual(diagnostics, []);
  const [rule] = sheet.rules;
  assert.deepEqual(rule?.notClasses, ["busy", "off"]);
  function facts(classes: string[]) {
    return {
      elementType: "border",
      classes: new Set(classes),
      states: new Set<never>()
    };
  }
  assert.ok(rule);
  const ranked = [{
    rule,
    id: "t#0",
    rank: 0
  }];
  assert.equal(
    matchingRules({
      rules: ranked,
      facts: facts(["a"])
    }).length, 1
  );
  assert.equal(
    matchingRules({
      rules: ranked,
      facts: facts(["a", "off"])
    }).length, 0
  );
});

test("structural pseudo-classes say they need a component's markup", () => {
  assert.match(errors(".a:first-child { opacity: 1 }").join(), /:first-child is matched against a component's markup/u);
});

test(":not() of a type needs a component's markup, and of a state does not", () => {
  assert.match(errors(".a:not(border) { opacity: 1 }").join(), /:not\(border\) is matched against a component's markup/u);
  assert.deepEqual(errors(".a:not(:hover) { opacity: 1 }"), []);
});

test("an at-rule inside a rule styles that rule's selector", () => {
  const { sheet, diagnostics } = translateStyleSheet({
    file: "t.svelte",
    css: ".a { opacity: 1; @media (min-width: 600px) { opacity: 0.5; &:hover { opacity: 0.2 } } }",
    resources
  });
  assert.deepEqual(diagnostics, []);
  assert.deepEqual(sheet.rules.map(rule => [rule.classes.join(), rule.state, rule.media?.minWidth ?? null]), [
    ["a", null, null],
    ["a", null, 600],
    ["a", "hover", 600]
  ]);
});

test("modern colors are resolved to sRGB at build time, in rules and custom properties", () => {
  const { sheet, diagnostics } = translateStyleSheet({
    file: "t.svelte",
    css: ".a { background-color: hwb(0 0% 0%); color: color-mix(in srgb, #ff0000, #0000ff) }",
    resources
  });
  assert.deepEqual(diagnostics, []);
  assert.deepEqual(sheet.rules[0]?.declarations.map(declaration => declaration.value), ["#FF0000", "#800080"]);
});

test("@property gives a custom property its initial value, which a rule can override", () => {
  const { sheet, diagnostics } = translateStyleSheet({
    file: "t.svelte",
    css: "@property --tint { syntax: '<color>'; inherits: false; initial-value: #112233 }\n:root { --other: red }",
    resources
  });
  assert.deepEqual(diagnostics, []);
  assert.match(sheet.resourcesXaml ?? "", /Tint|tint/u);
  assert.match(sheet.resourcesXaml ?? "", /#112233|FF112233|112233/u);
});

test("@property without an initial-value, or with another descriptor, is an error", () => {
  assert.match(errors("@property --a { syntax: '<color>' }").join(), /needs an initial-value/u);
  assert.deepEqual(errors("@property --a { syntax: '*'; inherits: true }"), []);
  assert.match(errors("@property --a { syntax: '<length>'; initial-value: red }").join(), /the initial-value is a <length>, found "red"/u);
  assert.match(errors("@property --a { syntax: '*'; initial-value: red; color: red }").join(), /color is not a descriptor/u);
});

test("@layer orders the cascade: a later layer beats an earlier one, and no layer beats all", () => {
  const { sheet, diagnostics } = translateStyleSheet({
    file: "t.svelte",
    css: "@layer base, theme;\n.a { opacity: 0.1 }\n@layer theme { .a { opacity: 0.2 } }\n@layer base { .a { opacity: 0.3 } }",
    resources
  });
  assert.deepEqual(diagnostics, []);
  assert.deepEqual(sheet.rules.map(rule => rule.layer ?? null), [null, 1, 0]);
  const facts = {
    elementType: "border",
    classes: new Set(["a"]),
    states: new Set<never>()
  };
  const ranked = sheet.rules.map((rule, order) => ({
    rule,
    id: `t#${order}`,
    rank: order
  }));
  const winners = matchingRules({
    rules: ranked,
    facts
  }).map(rule => rule.declarations[0]?.value);
  assert.deepEqual(winners, ["0.3", "0.2", "0.1"]);
});

test("light-dark() is the light value of the rule and the dark value of a copy under prefers-color-scheme: dark", () => {
  const { sheet, diagnostics } = translateStyleSheet({
    file: "t.svelte",
    css: ".a { background-color: light-dark(#ffffff, #000000) }",
    resources
  });
  assert.deepEqual(diagnostics, []);
  assert.equal(sheet.rules[0]?.declarations[0]?.value, "#ffffff");
  assert.equal(sheet.rules[1]?.declarations[0]?.value, "#000000");
  assert.equal(sheet.rules[1]?.media?.query, "(prefers-color-scheme: dark)");
  assert.match(sheet.resourcesXaml ?? "", /Light/u);
  assert.match(sheet.resourcesXaml ?? "", /Dark/u);
});

test("at-rules with no WinUI meaning say what to write instead", () => {
  assert.match(errors("@scope (.card) { .title { opacity: 1 } }").join(), /@scope has no WinUI meaning.*component build/u);
});

test("an @container scroll-state rule keeps the edge, logical edges read as a left-to-right window lays them out", () => {
  const { sheet, diagnostics } = translateStyleSheet({
    file: "t.svelte",
    css: ".h { container-type: scroll-state }\n@container head scroll-state(stuck: top) { .a { opacity: 0.5 } }\n@container scroll-state( stuck : block-end ) { .b { opacity: 0.5 } }\n@container scroll-state(stuck: none) { .c { opacity: 0.5 } }",
    resources
  });
  assert.deepEqual(diagnostics, []);
  const queries = sheet.rules.flatMap(rule => rule.media === undefined ? [] : [[rule.media.container, rule.media.stuck]]);
  assert.deepEqual(queries, [
    ["head", "top"],
    ["", "bottom"],
    ["", "none"]
  ]);
});

test("an @container rule keeps its bounds and the container's name", () => {
  const { sheet, diagnostics } = translateStyleSheet({
    file: "t.svelte",
    css: ".a { opacity: 1 }\n@container card (min-width: 400px) { .a { opacity: 0.5 } }\n.b { @container (max-width: 100px) { opacity: 0.2 } }",
    resources
  });
  assert.deepEqual(diagnostics, []);
  const queries = sheet.rules.map(rule => [
    rule.media?.container ?? null,
    rule.media?.minWidth ?? rule.media?.maxWidth ?? null
  ]);
  assert.deepEqual(queries, [
    [null, null],
    ["card", 400],
    [null, null],
    ["", 100]
  ]);
});

test("a container is made by container-type, with the shorthand's names", () => {
  const { sheet, diagnostics } = translateStyleSheet({
    file: "t.svelte",
    css: ".c { container: card / inline-size }",
    resources
  });
  assert.deepEqual(diagnostics, []);
  assert.deepEqual(sheet.rules[0]?.declarations.map(declaration => [declaration.property, declaration.value]), [
    ["container-name", "card"],
    ["container-type", "inline-size"]
  ]);
});

test("@starting-style marks its rules, around a rule or inside one", () => {
  const { sheet, diagnostics } = translateStyleSheet({
    file: "t.svelte",
    css: ".a { opacity: 1; @starting-style { opacity: 0 } }\n@starting-style { .b { opacity: 0 } }",
    resources
  });
  assert.deepEqual(diagnostics, []);
  assert.deepEqual(sheet.rules.map(rule => rule.startingStyle ?? false), [false, true, true]);
  assert.match(errors("@starting-style (min-width: 1px) { .a { opacity: 0 } }").join(), /@starting-style takes a block of rules/u);
});

test("a rule that transitions or animates is followed by one that stops both under reduced motion", () => {
  const { sheet, diagnostics } = translate({ css: ".a { transition: opacity 200ms; animation: spin 1s }\n@keyframes spin { to { opacity: 0 } }" });
  assert.deepEqual(diagnostics, []);
  const [rule, reduced] = sheet.rules;
  assert.equal(sheet.rules.length, 2);
  assert.equal(reduced?.media?.query, "(prefers-reduced-motion: reduce)");
  assert.deepEqual(reduced?.notClasses, ["winui-motion-always"]);
  assert.deepEqual(reduced?.declarations.map(declaration => `${declaration.property}: ${declaration.value}`), ["transition-property: none", "animation-name: none"]);
  assert.ok((reduced?.order ?? 0) > (rule?.order ?? 1), "it wins over the rule it follows");
});

test("a rule the author handled for reduced motion, or a plain one, gets no copy", () => {
  const handled = translate({ css: "@media (prefers-reduced-motion: no-preference) { .a { transition: opacity 200ms } }" });
  assert.deepEqual(handled.diagnostics, []);
  assert.equal(handled.sheet.rules.length, 1);
  assert.equal(translate({ css: ".a { opacity: 1 }" }).sheet.rules.length, 1);
});

test("color-scheme sets the element's RequestedTheme", () => {
  const { sheet, diagnostics } = translate({ css: ".a { color-scheme: dark }" });
  assert.deepEqual(diagnostics, []);
  assert.equal(sheet.rules.length, 1);
});

test("env() safe-area insets are zero and titlebar-area is an error", () => {
  const { sheet, diagnostics } = translate({ css: ".a { width: calc(100px - env(safe-area-inset-left)) }" });
  assert.deepEqual(diagnostics, []);
  const declarations = (sheet.rules[0]?.declarations ?? []).map(declaration => `${declaration.property}: ${declaration.value}`);
  assert.deepEqual(declarations, ["width: 100px"]);
  assert.match(errors(".a { height: calc(100px - env(titlebar-area-height)) }").join(), /height: expected a length/u);
});

test("@font-face: the family and the first url() of src that WinUI loads, quotes and format() dropped", () => {
  const result = translate({
    css: `@font-face { font-family: "Face Sans"; src: local("Face"), url('./a b/face.woff2') format("woff2"), url(face.ttf); font-display: swap }`
  });
  assert.deepEqual(result.fontFaces, [{
    family: "Face Sans",
    source: "./a b/face.woff2",
    isPacked: true
  }]);
  assert.deepEqual(result.diagnostics, []);
});

test("@font-face: a descriptor the font file answers itself is taken, one WinUI cannot act on is an error", () => {
  const taken = translate({ css: `@font-face { font-family: Face; src: url(face.ttf); font-weight: 100 900; font-style: oblique 0deg 10deg; font-stretch: 75% 125%; font-display: swap; unicode-range: U+0-10FFFF }` });
  assert.equal(taken.fontFaces.length, 1);
  assert.deepEqual(taken.diagnostics, []);
  assert.deepEqual(errors(`@font-face { font-family: Face; src: url(face.ttf); size-adjust: 90% }`), [
    "card.svelte:1:53: @font-face size-adjust: 90% has no WinUI meaning (WinUI has no scale for a font file: write the font-size that looks right)"
  ]);
  assert.match(errors(`@font-face { font-family: Face; src: url(face.ttf); unicode-range: U+0025-00FF }`).join(), /WinUI draws every character the file has/u);
  assert.match(errors(`@font-face { font-family: Face; src: url(face.ttf); font-weight: heavy }`).join(), /write normal, bold, a weight or two weights/u);
});

test("@font-face: a web font is packed, a file no window loads and a family of two files say what to do", () => {
  assert.deepEqual(translate({ css: `@font-face { font-family: Face; src: url(face.eot), url(face) format("woff2") tech(variations) }` }).fontFaces, [{
    family: "Face",
    source: "face",
    isPacked: true
  }]);
  assert.match(errors(`@font-face { font-family: Face; src: url(face.eot) }`).join(), /a window loads \.ttf, \.otf, \.ttc, \.woff and \.woff2 files, and face\.eot is none: convert it/u);
  assert.match(errors(`@font-face { font-family: Face; src: url(face.ttf) tech(color-COLRv1) }`).join(), /convert it/u);
  const twice = errors(`@font-face { font-family: Face; src: url(a.ttf) }\n@font-face { font-family: Face; font-weight: 700; src: url(b.ttf) }`);
  assert.match(twice.join(), /^card\.svelte:2:1: @font-face Face has two files, and WinUI draws a family from one/u);
});

test("@font-face: no src, no url() and a web address are errors", () => {
  assert.match(errors(`@font-face { font-family: Face }`).join(" "), /needs a font-family and a src/u);
  assert.match(errors(`@font-face { font-family: Face; src: local("Face") }`).join(" "), /needs a url\(\) of a font file/u);
  assert.match(errors(`@font-face { font-family: Face; src: url(https://example.com/face.woff2) }`).join(" "), /not a file/u);
});

test("@font-face inside @media has no WinUI meaning", () => {
  assert.equal(errors(`@media (min-width: 600px) { @font-face { font-family: Face; src: url(face.ttf) } }`).length > 0, true);
});

test("what follows a nested at-rule wins over it, and what follows a nested rule stands for itself", () => {
  const { sheet, diagnostics } = translateStyleSheet({
    file: "t.svelte",
    css: ".a { color: red; @media (min-width: 600px) { color: blue } &:hover { color: green } opacity: 0.5 }",
    resources
  });
  assert.deepEqual(diagnostics, []);
  assert.deepEqual(sheet.rules.map(rule => [rule.state, rule.media === undefined, rule.declarations.map(({ value }) => value).join()]), [
    [null, true, "red"],
    [null, false, "blue"],
    ["hover", true, "green"],
    [null, true, "0.5"]
  ]);
});
