import assert from "node:assert/strict";
import { test } from "node:test";

import { resourceDescription } from "./resource-description.ts";
import { resourceNamed } from "./resource-table.ts";

test("a brush description names the chain it follows to its color", () => {
  const brush = resourceNamed("AccentFillColorDefaultBrush");
  assert.ok(brush);
  assert.match(resourceDescription(brush), /Resolves .*AccentFillColorDefaultBrush .*→/u);
});

test("an accent resource says it follows the system accent", () => {
  const brush = resourceNamed("AccentFillColorDefaultBrush");
  assert.ok(brush);
  assert.match(resourceDescription(brush), /system accent color/u);
});

test("a resource without a chain keeps its own description", () => {
  const radius = resourceNamed("ControlCornerRadius");
  assert.ok(radius);
  assert.equal(resourceDescription(radius), radius.description);
});
