import assert from "node:assert/strict";
import { test } from "node:test";

import { resourceHover } from "#src/hover/resource-hover.ts";

const TEXT = ".a { color: var(--accent-button-background) }";

function hover() {
  return resourceHover({
    text: TEXT,
    offset: TEXT.indexOf("accent-button"),
    isEnabled: true
  });
}

test("the hover over a brush shows the chain under the swatches", () => {
  assert.match(hover()?.html ?? "", /AccentFillColorDefaultBrush/u);
});

test("the hover ends with links to the Learn pages of the resource, as anchors", () => {
  assert.match(hover()?.html ?? "", /<a [^>]*href="https:\/\/learn\.microsoft\.com\//u);
});

test("the hover over a non-color resource leaves out the value the inline hint shows", () => {
  const text = ".a { border-radius: var(--control-corner-radius) }";
  const found = resourceHover({
    text,
    offset: text.indexOf("control-corner"),
    isEnabled: true
  });
  assert.match(found?.html ?? "", /ControlCornerRadius/u);
  assert.doesNotMatch(found?.html ?? "", /value <code>4px/u);
});
