import { registerPropertyGroups } from "#src/css/runtime/runtime.js";
import { writeHandler } from "#src/css/runtime/engine/sheet-registry.js";
import type { PropertyGroup } from "#src/css/translate/engine/property-kit.js";
import assert from "node:assert/strict";
import { test } from "node:test";

function writeOnly(target: string) {
  return {
    members: [],
    lower: () => [],
    writes: {
      [target]: () => null
    }
  } satisfies PropertyGroup;
}

test("groups with no property of their own do not take each other's place", () => {
  const first = writeOnly("first");
  const second = writeOnly("second");
  registerPropertyGroups([first]);
  registerPropertyGroups([second]);

  assert.equal(writeHandler("first"), first.writes["first"]);
  assert.equal(writeHandler("second"), second.writes["second"]);
});

test("a group registered again replaces itself", () => {
  const again = writeOnly("first");
  registerPropertyGroups([again]);

  assert.equal(writeHandler("first"), again.writes["first"]);
});
