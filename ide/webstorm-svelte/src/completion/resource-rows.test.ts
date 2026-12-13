import assert from "node:assert/strict";
import { test } from "node:test";

import { resourceCompletion } from "#src/completion/resource-completion.ts";
import { resourceHover } from "#src/hover/resource-hover.ts";

const TEXT = ".a { color: var(--) }";
const rows = resourceCompletion({
  text: TEXT,
  offset: TEXT.indexOf("--") + 2,
  isEnabled: true
});

function rowOf(property: string) {
  const row = rows.find(candidate => candidate.label === property);
  assert.notEqual(row, undefined, property);
  return row;
}

function svgOf(property: string) {
  const row = rowOf(property);
  return row !== undefined && "image" in row && row.image !== undefined ? row.image.svg : "";
}

test("a brush row has the light and dark swatch of the color it paints, and its popup the chain", () => {
  const svg = svgOf("--accent-aafill-color-default-brush");
  assert.match(svg, /fill="#005a9e"/u);
  assert.match(svg, /fill="#76b9ed"/u);
  assert.match(rowOf("--accent-aafill-color-default-brush")?.documentation ?? "", /SystemAccentColorLight2/u);
  assert.match(rowOf("--accent-aafill-color-default-brush")?.documentation ?? "", /system accent/u);
});

test("an alias row follows the alias to the brush and its color", () => {
  assert.match(svgOf("--accent-button-background"), /fill="#76b9ed"/u);
  const documentation = rowOf("--accent-button-background")?.documentation ?? "";
  assert.match(documentation, /AccentButtonBackground.*AccentFillColorDefaultBrush.*SystemAccentColorLight2/su);
});

test("an acrylic row shows its fallback color and says it is acrylic", () => {
  assert.match(svgOf("--accent-acrylic-background-fill-color-base-brush"), /<rect /u);
  assert.match(rowOf("--accent-acrylic-background-fill-color-base-brush")?.documentation ?? "", /acrylic/iu);
});

test("a corner radius row draws a rounded corner", () => {
  assert.match(svgOf("--control-corner-radius"), /<path d="M2 14 V6 Q2 2/u);
});

test("the hover over a brush shows the chain under the swatches", () => {
  const text = ".a { color: var(--accent-button-background) }";
  const found = resourceHover({
    text,
    offset: text.indexOf("accent-button"),
    isEnabled: true
  });
  assert.match(found?.html ?? "", /AccentFillColorDefaultBrush/u);
});


test("a row's popup and the hover end with links to the Learn pages of the resource, as anchors", () => {
  const documentation = rowOf("--accent-button-background")?.documentation ?? "";
  assert.match(documentation, /<a [^>]*href="https:\/\/learn\.microsoft\.com\/[^"]*button"/u);
  assert.match(documentation, /href="https:\/\/learn\.microsoft\.com\/[^"]*xaml-theme-resources"/u);
  const text = ".a { color: var(--accent-button-background) }";
  const found = resourceHover({
    text,
    offset: text.indexOf("accent-button"),
    isEnabled: true
  });
  assert.match(found?.html ?? "", /<a [^>]*href="https:\/\/learn\.microsoft\.com\//u);
});
