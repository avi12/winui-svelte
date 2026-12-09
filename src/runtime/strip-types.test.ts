import assert from "node:assert/strict";
import { test } from "node:test";
import { stripTypes } from "#src/runtime/strip-types.js";

const SOURCE = `import { used, unused } from "values";
import type { Shape } from "types";

export function count(shape: Shape) {
  $effect(() => {
    used;
  });
  if (false) {
    used(shape as unknown);
  }
}
`;

test("types go, and nothing else does", () => {
  const code = stripTypes(SOURCE);
  assert.doesNotMatch(code, /Shape|unknown/u);
  assert.match(code, /unused/u, "an import only markup might use stays");
  assert.match(code, /\$effect\(\(\) => \{\s*used;/u, "a statement with no visible effect stays");
  assert.match(code, /if \(false\) \{\s*used\(shape/u, "a branch never taken stays");
});
