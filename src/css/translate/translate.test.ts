import { formatDiagnostic } from "./translate.ts";
import { parseSelectorList } from "#src/css/parse/selectors/selectors.js";
import { errors, stylesFor, translate } from "#src/css/translate/translate/test-support/fixtures.js";
import assert from "node:assert/strict";
import { test } from "node:test";

test("selectors: classes, a type, a state and Svelte's scope", () => {
  const [result] = parseSelectorList("text-block.title.svelte-abc:hover");
  assert.deepEqual(result, {
    isValid: true,
    warnings: [],
    selector: {
      elementType: "text-block",
      classes: ["title", "svelte-abc"],
      notClasses: [],
      state: "hover",
      moreStates: [],
      notStates: [],
      specificity: 301,
      isRoot: false,
      pseudoElement: null
    }
  });
});

test("selectors: :where() adds its classes at no specificity", () => {
  const [result] = parseSelectorList(".card:where(.svelte-abc)");
  assert.equal(result?.isValid && result.selector.specificity, 100);
  assert.deepEqual(result?.isValid && result.selector.classes, ["card", "svelte-abc"]);
});

test("selectors: a list is several selectors", () => {
  assert.equal(parseSelectorList(".a, .b").length, 2);
});

test("selectors: every state WinUI reports", () => {
  for (const state of ["hover", "active", "focus", "focus-visible", "disabled", "checked"]) {
    const [result] = parseSelectorList(`.a:${state}`);
    assert.equal(result?.isValid && result.selector.state, state);
  }
});

test("selectors: a combinator says why it is not supported", () => {
  for (const selector of [".a .b", ".a > .b", ".a + .b", ".a ~ .b"]) {
    const [result] = parseSelectorList(selector);
    assert.equal(result?.isValid, false);
    assert.match(result?.isValid === false ? result.reason : "", /descendant, child and sibling selectors have no WinUI meaning/u);
  }
});

test("selectors: what only a component's markup answers, and a part WinUI has not, are rejected", () => {
  assert.equal(parseSelectorList("[a]")[0]?.isValid, false);
  assert.equal(parseSelectorList("#a")[0]?.isValid, false);
  assert.equal(parseSelectorList(".a:first-child")[0]?.isValid, false);
  assert.equal(parseSelectorList(".a::before")[0]?.isValid, false);
});

test("a sheet becomes rules in source order, one per selector", () => {
  const { sheet, diagnostics } = translate({ css: ".card.svelte-x { padding: 12px 16px }\n.a, text-block.b { opacity: .5 }" });
  assert.deepEqual(diagnostics, []);
  assert.equal(sheet.id, "card.svelte");
  assert.deepEqual(sheet.rules.map(rule => [rule.elementType, rule.classes, rule.order]), [
    [null, ["card", "svelte-x"], 0],
    [null, ["a"], 1],
    ["text-block", ["b"], 2]
  ]);
});

test("a rule's shorthands are stored as longhands", () => {
  const { sheet } = translate({ css: ".a { padding: 1px 2px; border: 1px solid red }" });
  assert.deepEqual(sheet.rules[0]?.declarations.map(declaration => declaration.property), [
    "padding-top",
    "padding-right",
    "padding-bottom",
    "padding-left",
    "border-top-width",
    "border-right-width",
    "border-bottom-width",
    "border-left-width",
    "border-style",
    "border-color"
  ]);
});

test("custom properties on :root become explicit light, dark and high contrast dictionaries", () => {
  const { sheet, diagnostics } = translate(
    {
      css: `
:root { --accent: #0af; --gap: 8px }
@media (prefers-color-scheme: dark) { :root { --accent: #fa0 } }
.a { color: var(--accent) }`
    }
  );
  assert.deepEqual(diagnostics, []);
  assert.deepEqual(sheet.rules.length, 2, "the rule and its copy for the dark theme");
  const xaml = sheet.resourcesXaml ?? "";
  assert.doesNotMatch(xaml, /x:Key="Default"/u);
  assert.match(xaml, /<ResourceDictionary x:Key="Light">/u);
  assert.match(xaml, /<ResourceDictionary x:Key="Dark">/u);
  assert.match(xaml, /<ResourceDictionary x:Key="HighContrast">/u);
  assert.match(xaml, /<Color x:Key="Accent">#00AAFF<\/Color>/u);
  assert.match(xaml, /<SolidColorBrush x:Key="AccentBrush" Color="\{StaticResource Accent\}"\/>/u);
  assert.match(xaml, /<Color x:Key="Accent">#FFAA00<\/Color>/u);
  assert.match(xaml, /<x:Double x:Key="Gap">8<\/x:Double>/u);
});

test("a sheet with one value per custom property keeps a single Default dictionary", () => {
  const { sheet } = translate({ css: ":root { --accent: #0af }" });
  assert.match(sheet.resourcesXaml ?? "", /<ResourceDictionary x:Key="Default">/u);
  assert.doesNotMatch(sheet.resourcesXaml ?? "", /x:Key="(Light|Dark|HighContrast)"/u);
});

test("@media (forced-colors: active) declares the high contrast values, over the defaults", () => {
  const { sheet, diagnostics } = translate({
    css: ":root { --accent: #0af; --card-border: red; --button-background: #123 }\n@media (forced-colors: active) { :root { --accent: var(--system-color-highlight-color); --button-background: CanvasText } }"
  });
  assert.deepEqual(diagnostics, []);
  const xaml = sheet.resourcesXaml ?? "";
  const highContrast = /<ResourceDictionary x:Key="HighContrast">([\s\S]*?)<\/ResourceDictionary>/u.exec(xaml)?.[1] ?? "";
  assert.match(highContrast, /<StaticResource x:Key="Accent" ResourceKey="SystemColorHighlightColor"\/>/u);
  assert.match(highContrast, /<SolidColorBrush x:Key="AccentBrush" Color="\{ThemeResource SystemColorHighlightColor\}"\/>/u);
  assert.match(highContrast, /<SolidColorBrush x:Key="ButtonBackground" Color="\{ThemeResource SystemColorWindowTextColor\}"\/>/u);
  assert.match(highContrast, /<Color x:Key="CardBorder">#FF0000<\/Color>/u);
  const light = /<ResourceDictionary x:Key="Light">([\s\S]*?)<\/ResourceDictionary>/u.exec(xaml)?.[1] ?? "";
  assert.match(light, /<Color x:Key="Accent">#00AAFF<\/Color>/u);
  assert.match(light, /<SolidColorBrush x:Key="ButtonBackground" Color="#112233"\/>/u);
});

test("a custom property only forced colors declare is an error", () => {
  assert.match(errors("@media (forced-colors: active) { :root { --x: red } }").join(), /--x is declared for forced-colors only/u);
});

test("a style rule under a scheme or forced colors follows the environment at run time", () => {
  for (const query of ["(forced-colors: active)", "(prefers-color-scheme: dark)", "(prefers-contrast: more)"]) {
    const { sheet, diagnostics } = translate({ css: `@media ${query} { .a { color: red } }` });
    assert.deepEqual(diagnostics, []);
    const [rule] = sheet.rules;
    assert.equal(rule?.media?.query, query);
    assert.deepEqual(rule?.declarations.map(declaration => declaration.property), ["color"]);
  }
});

test("a rule under reduced motion, reduced transparency or a boolean query keeps the query for the runtime", () => {
  const queries = [
    "(prefers-reduced-motion: reduce)",
    "(prefers-reduced-transparency: reduce)",
    "not (prefers-reduced-motion)",
    "(min-width: 600px) and (prefers-contrast: more)",
    "(400px <= width <= 700px) or (pointer: coarse)"
  ];
  for (const query of queries) {
    const { sheet, diagnostics } = translate({ css: `@media ${query} { .a { color: red } }` });
    assert.deepEqual(diagnostics, [], query);
    assert.equal(sheet.rules[0]?.media?.query, query);
  }
});

test("a pure size query keeps its bounds and no query", () => {
  const { sheet } = translate({ css: "@media (min-width: 600px) { .a { color: red } }" });
  assert.equal(sheet.rules[0]?.media?.minWidth, 600);
  assert.equal(sheet.rules[0]?.media?.query, undefined);
});

test("a feature nothing can answer is an error that names it", () => {
  assert.match(errors("@media (made-up: 1) { .a { color: red } }").join(), /@media \(made-up\) is not a media feature this library can answer/u);
});

test("a custom property of :root cannot depend on the environment beyond the scheme", () => {
  assert.match(errors("@media (prefers-reduced-motion: reduce) { :root { --x: red } }").join(), /--x has no WinUI meaning here/u);
});

test("a custom property declared for light and dark both needs no default", () => {
  const { diagnostics } = translate({
    css: "@media (prefers-color-scheme: light) { :root { --x: red } }\n@media (prefers-color-scheme: dark) { :root { --x: blue } }"
  });
  assert.deepEqual(diagnostics, []);
});

test("a custom property of a class is a resource of that rule, not of the app", () => {
  const { sheet, diagnostics } = translate({ css: ".a { --tone: red; color: var(--tone) }" });
  assert.deepEqual(diagnostics, []);
  assert.equal(sheet.resourcesXaml, null);
  assert.deepEqual(sheet.rules[0]?.declarations.map(declaration => declaration.property), ["color"]);
  const xaml = sheet.rules[0]?.resourcesXaml ?? "";
  assert.match(xaml, /<ResourceDictionary x:Key="Default">/u);
  assert.match(xaml, /<Color x:Key="Tone">#FF0000<\/Color>/u);
  assert.match(xaml, /<SolidColorBrush x:Key="ToneBrush"/u);
});

test("a custom property of a class can differ by color scheme, and :root stays the app's", () => {
  const { sheet, diagnostics } = translate({
    css: ":root { --accent: #0af }\n.a { --button-background: #111 }\n@media (prefers-color-scheme: dark) { .a { --button-background: #eee } }"
  });
  assert.deepEqual(diagnostics, []);
  assert.match(sheet.resourcesXaml ?? "", /Accent/u);
  assert.doesNotMatch(sheet.resourcesXaml ?? "", /ButtonBackground/u);
  const [light, dark] = sheet.rules.map(rule => rule.resourcesXaml ?? "");
  assert.match(light ?? "", /x:Key="Default"/u);
  assert.match(dark ?? "", /x:Key="Dark"/u);
  assert.doesNotMatch(dark ?? "", /x:Key="Default"/u);
  assert.match(dark ?? "", /Color="#EEEEEE"/u);
});

test("a custom property can be var() of another one the sheet declares, in a class or on :root", () => {
  const scoped = translate({ css: ":root { --neon: #22d3ee }\n.a { --accent-fill-color-default: var(--neon); --tone: var(--tone-base); --tone-base: #112233 }" });
  assert.deepEqual(scoped.diagnostics, []);
  const xaml = scoped.sheet.rules[0]?.resourcesXaml ?? "";
  assert.match(xaml, /x:Key="AccentFillColorDefault\w*"[^>]*(Color="#22D3EE"|>#22D3EE)/u);
  assert.match(xaml, /<Color x:Key="Tone">#112233<\/Color>/u);
  const root = translate({ css: ":root { --neon: #22d3ee; --tone: var(--neon) }" });
  assert.deepEqual(root.diagnostics, []);
  assert.match(root.sheet.resourcesXaml ?? "", /<Color x:Key="Tone">#22D3EE<\/Color>/u);
});

test("a control resource that reads a themed custom property gets each theme's value", () => {
  const { sheet, diagnostics } = translate({
    css: ":root { --share: #d3e3fd; --on-share: #041e49 }\n@media (prefers-color-scheme: dark) { :root { --share: #a8c7fa } }\n.a { --button-background: var(--share); --button-foreground: var(--on-share); --button-background-pointer-over: var(--share) }"
  });
  assert.deepEqual(diagnostics, []);
  const xaml = sheet.rules[0]?.resourcesXaml ?? "";
  const themes = Object.fromEntries([...xaml.matchAll(/<ResourceDictionary x:Key="(\w+)">([^]*?)<\/ResourceDictionary>/gu)].map(([, key = "", body = ""]) => [key, body]));
  assert.deepEqual(Object.keys(themes), ["Light", "Dark", "HighContrast"]);
  for (const key of ["ButtonBackground", "ButtonBackgroundPointerOver"]) {
    assert.match(themes["Light"] ?? "", new RegExp(`x:Key="${key}" Color="#D3E3FD"`, "u"));
    assert.match(themes["Dark"] ?? "", new RegExp(`x:Key="${key}" Color="#A8C7FA"`, "u"));
    assert.match(themes["HighContrast"] ?? "", new RegExp(`x:Key="${key}" Color="#D3E3FD"`, "u"));
  }

  assert.match(themes["Dark"] ?? "", /x:Key="ButtonForeground" Color="#041E49"/u);
});

test("a :root custom property that reads a themed one gets each theme's value", () => {
  const { sheet, diagnostics } = translate({
    css: ":root { --base: #111111; --tone: var(--base) }\n@media (prefers-color-scheme: dark) { :root { --base: #eeeeee } }"
  });
  assert.deepEqual(diagnostics, []);
  const xaml = sheet.resourcesXaml ?? "";
  assert.match(xaml, /x:Key="Light">[^]*?<Color x:Key="Tone">#111111<\/Color>/u);
  assert.match(xaml, /x:Key="Dark">[^]*?<Color x:Key="Tone">#EEEEEE<\/Color>/u);
});

test("a custom property can be var() of a Color resource WinUI defines, and follows the theme", () => {
  const { sheet, diagnostics } = translate({ css: ".a { --accent-fill-color-default: var(--system-accent-color) }" });
  assert.deepEqual(diagnostics, []);
  assert.match(sheet.rules[0]?.resourcesXaml ?? "", /\{ThemeResource SystemAccentColor\}|ResourceKey="SystemAccentColor"/u);
});

test("overriding a resource WinUI's own aliases stand for overrides the aliases too", () => {
  const { sheet, diagnostics } = translate({ css: ":root { --accent-fill-color-default: #22d3ee }" });
  assert.deepEqual(diagnostics, []);
  const xaml = sheet.resourcesXaml ?? "";
  assert.match(xaml, /<StaticResource x:Key="ToggleSwitchFillOn" ResourceKey="AccentFillColorDefaultBrush"\/>/u);
  assert.match(xaml, /<StaticResource x:Key="RadioButtonOuterEllipseCheckedFill" ResourceKey="AccentFillColorDefaultBrush"\/>/u);
  assert.ok(xaml.indexOf("ToggleSwitchFillOn") > xaml.indexOf("AccentFillColorDefaultBrush\" Color"), "an alias names a key defined above it");
});

test("a key the sheet sets itself is not replaced by the alias of another", () => {
  const { sheet } = translate({ css: ":root { --accent-fill-color-default: #22d3ee; --toggle-switch-fill-on: #ff0000 }" });
  const xaml = sheet.resourcesXaml ?? "";
  assert.match(xaml, /<SolidColorBrush x:Key="ToggleSwitchFillOn" Color="#FF0000"\/>/u);
  assert.doesNotMatch(xaml, /<StaticResource x:Key="ToggleSwitchFillOn"/u);
});

test("a custom property that is one light-dark() is a color of each theme, read here or not", () => {
  const { sheet, diagnostics } = translate({ css: ":root { --x: light-dark(#fff, #000) }" });
  assert.deepEqual(diagnostics, []);
  assert.match(sheet.resourcesXaml ?? "", /x:Key="Light">.*<Color x:Key="X">#FFFFFF<.*x:Key="Dark">.*<Color x:Key="X">#000000</su);
});

test("a custom property that is var() of itself is an error, not a loop", () => {
  assert.match(errors(".a { --x: var(--y); --y: var(--x) }").join(), /--x: expected a color or a length in px/u);
});

test("a custom property on a state rule is an error that names the resource to override", () => {
  assert.match(errors(".a:hover { --x: red }").join(), /--x has no WinUI meaning in a :hover rule/u);
});

test("a custom property of a key WinUI defines keeps WinUI's kind", () => {
  const { sheet, diagnostics } = translate({
    css: ".a { --button-background-pointer-over: red; --control-corner-radius: 6px; --button-padding: 4px; --system-accent-color: #0af }"
  });
  assert.deepEqual(diagnostics, []);
  const xaml = sheet.rules[0]?.resourcesXaml ?? "";
  assert.match(xaml, /<SolidColorBrush x:Key="ButtonBackgroundPointerOver" Color="#FF0000"\/>/u);
  assert.doesNotMatch(xaml, /<Color x:Key="ButtonBackgroundPointerOver"/u);
  assert.match(xaml, /<CornerRadius x:Key="ControlCornerRadius">6<\/CornerRadius>/u);
  assert.match(xaml, /<Thickness x:Key="ButtonPadding">4,4,4,4<\/Thickness>/u);
  assert.match(xaml, /<Color x:Key="SystemAccentColor">#00AAFF<\/Color>/u);
});

test("a custom property whose value cannot be the kind WinUI gives the key is an error", () => {
  assert.match(errors(".a { --button-background-pointer-over: 4px }").join(), /--button-background-pointer-over: ButtonBackgroundPointerOver is a WinUI Brush resource, and "4px" cannot be one/u);
  assert.match(errors(".a { --control-corner-radius: red }").join(), /ControlCornerRadius is a WinUI CornerRadius resource/u);
});

test("a custom property declared for dark only is an error", () => {
  const result = errors("@media (prefers-color-scheme: dark) { :root { --x: red } }");
  assert.equal(result.length, 1);
  assert.match(result[0] ?? "", /--x is declared for dark only/u);
});

test("a custom property must be a color or a length", () => {
  assert.match(errors(":root { --x: bold }").join(), /--x: expected a color or a length in px, found "bold"/u);
});

test("var(): a WinUI name is checked, a typo gets a suggestion", () => {
  const result = errors(".a { background: var(--card-background-fill-colour-default) }");
  assert.equal(result.length, 1);
  assert.match(result[0] ?? "", /^card\.svelte:1:6: background-color: --card-background-fill-colour-default is not a WinUI resource/u);
  assert.match(result[0] ?? "", /did you mean --card-background-fill-color-default/u);
});

test("var(): a color used where a brush is needed is explained", () => {
  assert.match(errors(".a { padding: var(--control-corner-radius) }").join(), /--control-corner-radius is a WinUI CornerRadius resource \(ControlCornerRadius\), and a Thickness is needed here/u);
});

test("var(): brushes and thicknesses and radii resolve to ThemeResource", () => {
  const { sheet, diagnostics } = translate({ css: ".a { padding: var(--button-padding); border-radius: var(--control-corner-radius); color: var(--text-fill-color-primary) }" });
  assert.deepEqual(diagnostics, []);
  assert.equal(sheet.rules.length, 1);
});

test("var(): a custom property of another sheet is unknown here", () => {
  assert.match(errors(".a { color: var(--elsewhere) }").join(), /--elsewhere is not a WinUI resource, nor a custom property this stylesheet declares/u);
});

test("what a sheet cannot say is an error with its position", () => {
  const result = errors(".a { color: red }\n.b {\n  float: left;\n}");
  assert.deepEqual(result, ["card.svelte:3:3: float has no WinUI meaning (WinUI has no float; use a grid or a stack-panel)"]);
});

test("positions are mapped back to the .svelte file", () => {
  // Generated line 1 maps to line 10, column 0 (AAUA: +0,+0,+10,+0 is "AAUA" with U=10).
  const result = translate({
    css: "box-shadow: x;\n.a { box-shadow: y }",
    map: {
      mappings: "AAUA;AAAA"
    }
  });
  const messages = result.diagnostics.map(formatDiagnostic);
  assert.match(messages.join("\n"), /card\.svelte:11:/u);
});

test("descendant selectors, nested descendants and at-rules about pages are errors", () => {
  assert.match(errors(".a .b { color: red }").join(), /descendant, child and sibling selectors have no WinUI meaning/u);
  assert.match(errors(".a { color: red; .b { color: blue } }").join(), /descendant, child and sibling selectors have no WinUI meaning/u);
  assert.match(errors("@page { margin: 1px }").join(), /@page has no WinUI meaning \(a window has no pages/u);
  assert.match(errors("@import 'a.css';").join(), /@import a\.css: there is no such file beside this stylesheet/u);
});

test(":root cannot style an element", () => {
  assert.match(errors(":root { color: red }").join(), /color has no WinUI meaning \(:root styles no element/u);
});

test("a syntax error is reported, not thrown", () => {
  assert.equal(errors(".a { color: red }\n}").length, 1);
});

test("cascade: every class must be on the element; a type-only rule matches the type", () => {
  const css = ".a.b { opacity: 0.1 }\ntext-block { opacity: 0.2 }";
  assert.deepEqual(
    stylesFor({
      css,
      facts: {
        elementType: "border",
        classes: ["a"]
      }
    }), []
  );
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
        elementType: "text-block",
        classes: []
      }
    }), [["Opacity", "0.2"]]
  );
});
