import { rulesOf } from "#src/css/translate/functions/test-support/described.js";
import { errors, translate } from "#src/css/translate/translate/test-support/fixtures.js";
import assert from "node:assert/strict";
import { test } from "node:test";

test("var() of nothing is its fallback, which may be another var()", () => {
  assert.deepEqual(rulesOf(".x { color: var(--none, red); width: var(--none, var(--other, 5px)) }"), [".x { color: red; width: 5px }"]);
});

test("var() inside a value and inside math is written in", () => {
  assert.deepEqual(
    rulesOf(":root { --gap: 4px } .x { width: calc(var(--gap) * 2); padding: var(--gap) 3px }"),
    [".x { width: 8px; padding-top: 4px; padding-right: 3px; padding-bottom: 4px; padding-left: 3px }"]
  );
});

test("a custom property may hold any value: a time, an easing, a list, a part of a color", () => {
  assert.deepEqual(
    rulesOf(":root { --rgb: 255 0 0; --font: Segoe UI, Arial; --line: 2px solid red } .x { color: rgb(var(--rgb) / 0.5); font-family: var(--font); border-top: var(--line) }"),
    [".x { color: rgb(255 0 0 / 0.5); font-family: Segoe UI, Arial; border-top-width: 2px; border-style: solid; border-color: red }"]
  );
  const [first = ""] = rulesOf(":root { --time: 200ms } .x { transition: opacity var(--time) }");
  assert.match(first, /transition-duration: 200ms/u);
});

test("a var() that WinUI can look up stays one", () => {
  const { sheet, diagnostics } = translate({ css: ":root { --w: 4px } .x { width: var(--w) }" });
  assert.deepEqual(diagnostics, []);
  assert.deepEqual(sheet.rules.map(rule => rule.declarations.map(({ value, resource }) => [value, resource])), [[["var(--w)", "W"]]]);
});

test("a rule whose class sets the property has its own value, by the cascade", () => {
  assert.deepEqual(
    rulesOf(":root { --p: 1px } .x { width: calc(var(--p) * 2) } .big { --p: 8px } .huge { --p: 9px }"),
    [".x { width: 2px }", ".x.big { width: 16px }", ".x.huge { width: 18px }"]
  );
});

test("a property no rule gives a value leaves the declaration unset, and a class gives it one", () => {
  assert.deepEqual(rulesOf(".x { width: calc(var(--p) * 2) } .big { --p: 8px }"), [".x { width: unset }", ".x.big { width: 16px }"]);
});

test("two properties that change apart have a value for both together, last", () => {
  assert.deepEqual(
    rulesOf(":root { --p: 1px; --q: 2px } .x { width: calc(var(--p) + var(--q)) } .p { --p: 10px } .q { --q: 20px }"),
    [".x { width: 3px }", ".x.q { width: 21px }", ".x.p { width: 12px }", ".x.p.q { width: 30px }"]
  );
});

test("a state sets a custom property, which a WinUI resource could not", () => {
  assert.deepEqual(rulesOf(".x { --c: red; color: var(--c) } .x:hover { --c: blue }"), [".x { color: red }", ".x:hover { color: blue }"]);
});

test("a value of the dark theme is written under its query", () => {
  assert.deepEqual(
    rulesOf(":root { --w: 1px } @media (prefers-color-scheme: dark) { :root { --w: 2px } } .x { width: calc(var(--w) * 3) }"),
    [".x { width: 3px }", ".x @ (prefers-color-scheme: dark) { width: 6px }"]
  );
});

test("light-dark() takes images, and a color inside a gradient", () => {
  assert.deepEqual(
    rulesOf(".x { background-image: light-dark(linear-gradient(red, blue), linear-gradient(blue, red)) }"),
    [".x { background-image: linear-gradient(red, blue) }", ".x @ (prefers-color-scheme: dark) { background-image: linear-gradient(blue, red) }"]
  );
});

test("a declaration written after one that depends on a class still wins over it", () => {
  assert.match(
    rulesOf(":root { --p: 1px } .x { margin: calc(var(--p) * 2); margin-left: 9px } .big { --p: 8px }").at(1) ?? "",
    /^\.x\.big \{ margin-top: 16px; .*margin-left: 16px; margin-left: 9px \}$/u
  );
});

test("if(style()) asks about the element's own custom properties", () => {
  assert.deepEqual(
    rulesOf(".x { width: if(style(--kind: wide): 10px; style(--count > 3): 5px; else: 1px) } .wide { --kind: wide } .many { --count: 4 }"),
    [".x { width: 1px }", ".x.many { width: 5px }", ".x.wide { width: 10px }"]
  );
  assert.deepEqual(rulesOf(".x { --a: 1px; width: if(style(--a): 2px; else: 3px); height: if(style(0px < --a <= 1px): 2px; else: 3px) }"), [".x { width: 2px; height: 2px }"]);
  assert.match(errors(".x { width: if(style(color: red): 1px; else: 2px) }").join(), /a style test reads a custom property/u);
});

test("@keyframes read a custom property with one value", () => {
  const { sheet, diagnostics } = translate({ css: ":root { --to: 0.5 } @keyframes k { to { opacity: var(--to) } } .x { animation: k 1s }" });
  assert.deepEqual(diagnostics, []);
  assert.equal(sheet.keyframes[0]?.steps[0]?.declarations[0]?.value, "0.5");
});

test("a custom property that computes one from another follows the theme too", () => {
  const { sheet, diagnostics } = translate({
    css: ":root { --gap: 4px; --big: calc(var(--gap) * 3) } @media (prefers-color-scheme: dark) { :root { --gap: 5px } } .x { width: var(--big) }"
  });
  assert.deepEqual(diagnostics, []);
  assert.match(sheet.resourcesXaml ?? "", /"Light">[\s\S]*"Big">12<[\s\S]*"Dark">[\s\S]*"Big">15</u);
});

test("a custom property set to initial has no value, and unset gives back the one of :root", () => {
  assert.deepEqual(rulesOf(":root { --p: 1px } .x { --p: initial; width: calc(var(--p, 7px) * 2) }"), [".x { width: 14px }"]);
  assert.deepEqual(rulesOf(":root { --p: 1px } .x { --p: unset; width: calc(var(--p, 7px) * 2) }"), [".x { width: 2px }"]);
});

test("what cannot be written in says why", () => {
  assert.match(errors(".x { width: calc(var(--none) * 2) }").join(), /width: --none is not a WinUI resource, nor a custom property this stylesheet declares/u);
  assert.match(errors(".x { width: calc(var(--control-corner-radius) * 2) }").join(), /--control-corner-radius is the WinUI resource ControlCornerRadius, whose value only the running app knows/u);
  assert.match(errors(":root { --ease: ease-out }").join(), /--ease: expected a color or a length in px/u);
});

test("a property with more values than a stylesheet should hold is refused", () => {
  const names = ["a", "b", "c", "d", "e", "f", "g"];
  const css = `.x { width: calc(${names.map(name => `var(--${name})`).join(" + ")}) } ${names.map(name => `:root { --${name}: 1px } .${name} { --${name}: 2px }`).join(" ")}`;
  assert.match(errors(css).join(), /can have more than 64 values together/u);
});
