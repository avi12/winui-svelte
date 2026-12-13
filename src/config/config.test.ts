import { defineConfig } from "./define-config.ts";
import { loadConfig } from "./load-config.ts";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";

test("defineConfig refuses an unknown top-level key", () => {
  assert.throws(() => defineConfig({
     windw: {} 
  } as never));
});

test("loadConfig fills the manifest from package.json and lets the config win", async () => {
  const root = mkdtempSync(path.join(tmpdir(), "config-"));
  writeFileSync(
    path.join(root, "package.json"), JSON.stringify({
     name: "demo",
     version: "1.2.3" 
  })
  );
  writeFileSync(path.join(root, "winui.config.ts"), "export default { manifest: { name: 'Demo App' } };");
  const config = await loadConfig(root);
  assert.equal(config.manifest?.name, "Demo App");
  assert.equal(config.manifest?.version, "1.2.3");
  assert.equal(config.manifest?.id, "demo");
});
