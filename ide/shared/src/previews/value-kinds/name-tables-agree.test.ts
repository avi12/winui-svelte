import assert from "node:assert/strict";
import { test } from "node:test";

import { mappingEntries, MappingKind } from "winui-svelte-ide/convert/conversion-table.ts";

import { ValueKind, valueKindOf } from "./value-kind-table.ts";
import { webTypesAttributes } from "./web-types-attributes.ts";

const attributes = webTypesAttributes();

const KINDS_OF_MAPPING = new Map<string, ValueKind[]>([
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
      .filter(attribute => attribute.name === name && !PLAIN_TYPES.has(String(attribute.value?.type)))
      .map(attribute => ({
         name,
         kind: valueKindOf(attribute.value?.type),
         expected 
      }))
      .filter(({ kind }) => !expected.includes(kind));
  });
  assert.deepEqual(disagreements, []);
});
