import { BUNDLE_TIMEOUT_MILLISECONDS, bundleEntry, IS_BUILT, ownFilesOf } from "./bundle-support.ts";
import assert from "node:assert/strict";
import path from "node:path";
import { test } from "node:test";

// A production bundle that calls `kept` ships `create()` and no registry.

const ENTRY = path.join(import.meta.dirname, "..", "treeshake-app", "kept-main.ts");

test("kept leaves no registry in a production bundle", {
  skip: !IS_BUILT,
  timeout: BUNDLE_TIMEOUT_MILLISECONDS
}, async () => {
  const { code, sourceFiles } = await bundleEntry(ENTRY);
  assert.equal(code.includes("winui-svelte.dev.registry"), false);
  assert.deepEqual(ownFilesOf(sourceFiles).filter(file => file.startsWith("dev/runtime/dev-registry")), []);
});
