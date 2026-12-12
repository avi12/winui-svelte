import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { isKnownType, typeKeyOf, ValueKind, valueKindOf } from "./value-kind-table.ts";

const webTypes = JSON.parse(readFileSync(new URL("../../../../../web-types.json", import.meta.url), "utf8"));
const attributes = webTypes.contributions.html.elements.flatMap(element => element.attributes ?? []);

function kindOf(name) {
  return valueKindOf(attributes.find(attribute => attribute.name === name)?.value?.type);
}

test("every type a prop of the library has was given a kind, `NONE` included", () => {
  const unknown = new Set(
    attributes.map(attribute => typeKeyOf(attribute.value?.type)).filter(key => key !== undefined && !isKnownType(key))
  );
  assert.deepEqual([...unknown], []);
});

test("the props that look like something map to what they look like", () => {
  assert.equal(kindOf("background"), ValueKind.BRUSH);
  assert.equal(kindOf("margin"), ValueKind.THICKNESS);
  assert.equal(kindOf("cornerRadius"), ValueKind.CORNER_RADIUS);
  assert.equal(kindOf("horizontalAlignment"), ValueKind.HORIZONTAL_ALIGNMENT);
  assert.equal(kindOf("orientation"), ValueKind.ORIENTATION);
  assert.equal(kindOf("isEnabled"), ValueKind.NONE);
});
