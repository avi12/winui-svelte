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

test("defineConfig accepts the build:done hook and refuses an unknown one", () => {
  assert.doesNotThrow(() => defineConfig({
     hooks: {
     "build:done"() {} 
  } 
  }));
  assert.throws(() => defineConfig({
     hooks: {
     "nope"() {} 
  } 
  } as never));
});

test("defineConfig accepts dev.pageScripts and refuses an unknown dev key", () => {
  const config = defineConfig({
     dev: {
     pageScripts: [{
     name: "overlay",
     file: "dist/overlay.js" 
  }] 
  } 
  });
  assert.equal(config.dev?.pageScripts?.[0]?.name, "overlay");
  assert.throws(() => defineConfig({
     dev: {
     pageScript: [] 
  } 
  } as never));
});

test("defineConfig accepts dev.extension", () => {
  const config = defineConfig({
     dev: {
     extension: {
     buildDir: "ext/.output",
     installDir: "ext/install" 
  } 
  } 
  });
  assert.equal(config.dev?.extension?.installDir, "ext/install");
  assert.throws(() => defineConfig({
     dev: {
     extension: {
     buildDir: "only" 
  } 
  } 
  } as never));
});

test("defineConfig accepts dev.serverThread, which the dev kernel reads", () => {
  assert.doesNotThrow(() => defineConfig({
     dev: {
     serverThread: false 
  } 
  }));
});
