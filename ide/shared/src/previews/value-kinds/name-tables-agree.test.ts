import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { mappingEntries, MappingKind } from "winui-svelte-ide/convert/conversion-table.ts";

import { ValueKind, valueKindOf } from "./value-kind-table.ts";

const webTypes = JSON.parse(readFileSync(new URL("../../../../../web-types.json", import.meta.url), "utf8"));
const attributes = webTypes.contributions.html.elements.flatMap(element => element.attributes ?? []);

const KINDS_OF_MAPPING = new Map([
  [MappingKind.COLOR, [ValueKind.COLOR, ValueKind.BRUSH]],
  [MappingKind.THICKNESS, [ValueKind.THICKNESS]],
  [MappingKind.CORNER_RADIUS, [ValueKind.CORNER_RADIUS]]
]);

// A prop typed as a plain number (the `cornerRadius` of a `Window`, in pixels) converts to CSS but has no type of its
// own to look up, so it is the one case the type table cannot tell
const PLAIN_TYPES = new Set(["number", "string", "boolean"]);

test("the conversion table and the type table agree on what a prop that converts to CSS is", () => {
  const disagreements = mappingEntries().flatMap(([name, mapping]) => {
    const expected = KINDS_OF_MAPPING.get(mapping.kind);
    if (expected === undefined) {
      return [];
    }

    return attributes
      .filter(attribute => attribute.name === name && !PLAIN_TYPES.has(attribute.value?.type))
      .map(attribute => ({
         name,
         kind: valueKindOf(attribute.value?.type),
         expected 
      }))
      .filter(({ kind }) => !expected.includes(kind));
  });
  assert.deepEqual(disagreements, []);
});
