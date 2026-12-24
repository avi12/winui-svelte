import { errors, translate } from "#src/css/translate/translate/test-support/fixtures.js";
import assert from "node:assert/strict";
import { test } from "node:test";

function rulesOf(css: string) {
  assert.deepEqual(errors(css), [], css);
  return translate({ css }).sheet.rules.map(({ classes, state, media, declarations }) => ({
    selector: [classes.join("."), state, media?.query].filter(part => part !== null && part !== undefined).join(" "),
    text: declarations.map(({ property, value }) => `${property}: ${value}`).join("; ")
  }));
}

function valuesOf({ css, property }: {
  css: string;
  property: string;
}) {
  return translate({ css }).sheet.rules.flatMap(({ declarations }) => declarations.filter(declaration => declaration.property === property).map(({ value }) => value));
}

test("currentcolor is the color the same rule sets", () => {
  assert.deepEqual(
    valuesOf({
    css: ".a { color: red; border: 1px solid currentcolor }",
    property: "border-color"
  }), ["red"]
  );
  assert.deepEqual(
    valuesOf({
    css: ".a { color: red; border-color: color-mix(in srgb, currentColor 50%, white) }",
    property: "border-color"
  }), ["#FF8080"]
  );
});

test("it follows the rules that change the color of the element", () => {
  const rules = rulesOf(".a { color: red; border-color: currentcolor } .a:hover { color: blue } .a.on { color: lime }");
  assert.ok(rules.some(({ selector, text }) => selector === "a hover" && text === "border-color: blue"), JSON.stringify(rules));
  assert.ok(rules.some(({ selector, text }) => selector === "a.on" && text === "border-color: lime"), JSON.stringify(rules));
});

test("it follows the theme through a custom property", () => {
  const rules = rulesOf(":root { --ink: black } @media (prefers-color-scheme: dark) { :root { --ink: white } } .a { color: var(--ink); border-color: currentcolor }");
  assert.ok(rules.some(({ selector, text }) => selector.includes("dark") && text.includes("border-color: white")), JSON.stringify(rules));
});

test("an element only some rule colors has WinUI's own text color elsewhere", () => {
  assert.deepEqual(
    valuesOf({
    css: ".a { border-color: currentcolor } .b { color: red }",
    property: "border-color"
  }), ["var(--text-fill-color-primary)", "red"]
  );
});

test("on color itself it leaves the color to WinUI", () => {
  assert.deepEqual(
    valuesOf({
    css: ".a { color: currentcolor }",
    property: "color"
  }), ["unset"]
  );
});

test("where no rule sets a color it is an error that says what to write", () => {
  const [message = "", ...rest] = errors(".a { border-color: currentcolor }");
  assert.deepEqual(rest, []);
  assert.match(message, /border-color: currentcolor is the color of the same element, and no rule here sets one/u);
  assert.match(message, /var\(--text-fill-color-primary\)/u);
});
