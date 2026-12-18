import { createNative } from "./lifecycle.ts";
import { registerControls } from "./registry.ts";
import assert from "node:assert/strict";
import { test } from "node:test";

// A hot swap of an unrelated module can evaluate the registry module again
// (and a thread loaded from a dev run holds a second copy of the package):
// the controls registered before must still render, and those registered
// through the new evaluation must render through the old one.

interface RegistryModule {
  readonly registerControls: typeof registerControls;
}

function isRegistryModule(value: unknown): value is RegistryModule {
  return typeof value === "object" && value !== null && "registerControls" in value && typeof value.registerControls === "function";
}

test("controls registered before the registry evaluates again still render, and so do those registered after", async () => {
  class StackPanel {}
  registerControls({ StackPanel });

  const again: unknown = await import(new URL("registry.ts?evaluation=again", import.meta.url).href);
  assert.ok(isRegistryModule(again));
  class Grid {}
  again.registerControls({ Grid });

  assert.ok(createNative("stack-panel").control instanceof StackPanel);
  assert.ok(createNative("grid").control instanceof Grid);
});
