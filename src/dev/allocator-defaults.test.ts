import assert from "node:assert/strict";
import { test } from "node:test";

import { applyAllocatorDefaults } from "./allocator-defaults.ts";

test("the dev server frees pages at once, unless the app chose its own purge delay", () => {
  const unset: Record<string, string | undefined> = {};
  applyAllocatorDefaults(unset);
  assert.equal(unset["MIMALLOC_PURGE_DELAY"], "0");
  const chosen: Record<string, string | undefined> = { MIMALLOC_PURGE_DELAY: "100" };
  applyAllocatorDefaults(chosen);
  assert.equal(chosen["MIMALLOC_PURGE_DELAY"], "100");
});
