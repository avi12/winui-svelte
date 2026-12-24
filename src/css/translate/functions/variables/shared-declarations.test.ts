import { loadWinuiCatalogue } from "#src/css/translate/engine/catalogue.js";
import { translateStyleSheet } from "#src/css/translate/translate.js";
import assert from "node:assert/strict";
import { test } from "node:test";

const resources = loadWinuiCatalogue();

test("a component writes in the custom properties and functions of a stylesheet it imports", () => {
  const theme = translateStyleSheet({
    file: "theme.css",
    css: ":root { --time: 200ms; --pad: 4px } @media (prefers-color-scheme: dark) { :root { --pad: 6px } } @function --twice(--a) { result: calc(var(--a) * 2) }",
    resources
  });
  assert.deepEqual(theme.diagnostics, []);
  const { sheet, diagnostics } = translateStyleSheet({
    file: "a.svelte",
    css: ".x { width: --twice(var(--pad)); height: var(--time-none, 3px) } .y { transition: opacity var(--time) }",
    resources: resources.extend(theme.declaredKinds),
    scopes: [theme.scope]
  });
  assert.deepEqual(diagnostics, []);
  const values = sheet.rules.filter(({ classes }) => classes.includes("x")).map(({ declarations }) => declarations.map(({ value }) => value));
  assert.deepEqual(values, [["8px", "3px"], ["12px"]]);
  assert.ok(sheet.rules.some(({ declarations }) => declarations.some(({ property, value }) => property === "transition-duration" && value === "200ms")));
});

test("a custom property no resource holds is an error in a component that never reads it, not in a stylesheet file", () => {
  const css = ":root { --ease: ease-out }";
  assert.deepEqual(
    translateStyleSheet({
    file: "theme.css",
    css,
    resources
  }).diagnostics, []
  );
  assert.equal(
    translateStyleSheet({
    file: "a.svelte",
    css,
    resources
  }).diagnostics.length, 1
  );
});
