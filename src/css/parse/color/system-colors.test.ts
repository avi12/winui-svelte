import { colorOfSystemBrush, replaceSystemColors, systemColorKey, systemColors } from "./system-colors.ts";
import { ResourceKind } from "#src/css/runtime/sheets/resources.js";
import { resolveVariable } from "#src/css/runtime/sheets/resources.js";
import { loadWinuiCatalogue } from "#src/css/translate/engine/catalogue.js";
import assert from "node:assert/strict";
import { test } from "node:test";

const catalogue = loadWinuiCatalogue();

test("every system color is a brush and two Colors that WinUI defines", () => {
  for (const [keyword, { brush, themed, forced }] of systemColors()) {
    assert.ok(
      resolveVariable({
      catalogue,
      name: brush,
      kind: ResourceKind.BRUSH
    }).isFound, `${keyword}: ${brush}`
    );
    assert.equal(catalogue.kindOf(themed), ResourceKind.COLOR, `${keyword}: ${themed}`);
    assert.equal(catalogue.kindOf(forced), ResourceKind.COLOR, `${keyword}: ${forced}`);
  }
});

test("a contrast theme has the color of its own by the name", () => {
  assert.equal(
    systemColorKey({
    keyword: "CanvasText",
    isForced: true
  }), "SystemColorWindowTextColor"
  );
  assert.equal(
    systemColorKey({
    keyword: "CanvasText",
    isForced: false
  }), "TextFillColorPrimary"
  );
  assert.equal(
    systemColorKey({
    keyword: "tomato",
    isForced: false
  }), undefined
  );
});

test("a system color is found wherever a value takes a color, in any case", () => {
  const cases = [
    ["color", "CanvasText", "var(--text-fill-color-primary)"],
    ["border", "1px solid ButtonBorder", "1px solid var(--control-stroke-color-default)"],
    ["background", "linear-gradient(accentcolor, Canvas)", "linear-gradient(var(--accent-fill-color-default), var(--solid-background-fill-color-base))"],
    ["background-image", "url(mark.png)", "url(mark.png)"],
    ["background-image", "url(\"mark field.png\")", "url(\"mark field.png\")"],
    ["animation-name", "mark", "mark"],
    ["font-family", "Canvas", "Canvas"],
    ["--accent", "AccentColor", "AccentColor"]
  ] as const;
  for (const [property, value, expected] of cases) {
    assert.equal(
      replaceSystemColors({
      property,
      value
    }), expected, `${property}: ${value}`
    );
  }
});

test("a brush of a system color has a Color for a place that takes no brush", () => {
  assert.equal(colorOfSystemBrush("--accent-fill-color-default"), "SystemAccentColor");
  assert.equal(colorOfSystemBrush("--card-stroke-color-default"), undefined);
});
