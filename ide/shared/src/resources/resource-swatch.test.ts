import assert from "node:assert/strict";
import { test } from "node:test";

import { drawnResourcesIn, resourceSwatchSvg } from "./resource-swatch.ts";

test("every var(--resource) of a colour, brush, corner radius or thickness line gets a picture", () => {
  const text = "a { border: 1px solid var(--card-stroke-color-default); background: var(--card-background-fill-color-default); border-radius: var(--control-corner-radius); padding: var(--button-padding); }";
  const drawn = drawnResourcesIn(text);
  assert.equal(drawn.length, 4);
  const [stroke, , radius, padding] = drawn;
  assert.match(stroke?.svg ?? "", /fill="#88888855"/u, "a faint colour sits on a checker");
  assert.match(radius?.svg ?? "", /<path d="M2 14 V6 Q2 2 6 2/u, "a 4 px radius draws a rounded corner");
  assert.match(padding?.svg ?? "", /<g fill/u, "a thickness draws its edges");
});

test("a colour the same in light and dark is one square, two halves only when they differ", () => {
  const same = resourceSwatchSvg({
     light: "#ff0000",
     dark: "#ff0000" 
  }) ?? "";
  const differ = resourceSwatchSvg({
     light: "#ffffff",
     dark: "#000000" 
  }) ?? "";
  assert.equal((same.match(/fill="#ff0000"/gu) ?? []).length, 1);
  assert.match(differ, /fill="#ffffff".*fill="#000000"/su);
});
