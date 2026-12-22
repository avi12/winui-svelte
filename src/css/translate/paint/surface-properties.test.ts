import { levels } from "#src/components/generated/metadata.js";
import { lower } from "#src/css/translate/properties/test-support/fixtures.js";
import { DEFAULT_SHADOW_OWNERS } from "#src/css/translate/paint/surface-properties.js";
import assert from "node:assert/strict";
import { test } from "node:test";

test("box-shadow: none turns a presenter's own shadow off", () => {
  const result = lower({
    elementType: "flyout-presenter",
    declarations: "box-shadow: none"
  });
  assert.deepEqual(result.errors, []);
  assert.deepEqual(result.setters, [["IsDefaultShadowEnabled", "False"]]);
});

test("box-shadow: none on an element with no shadow of its own sets nothing", () => {
  const result = lower({
    elementType: "border",
    declarations: "box-shadow: none"
  });
  assert.deepEqual(result.setters, []);
});

test("the presenters box-shadow: none reaches are the types that have IsDefaultShadowEnabled", () => {
  const owners = Object.values(levels)
    .filter(type => type.properties.includes("isDefaultShadowEnabled"))
    .map(type => type.tag);
  assert.deepEqual(new Set(owners), DEFAULT_SHADOW_OWNERS);
});
