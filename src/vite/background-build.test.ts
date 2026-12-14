import { buildApp } from "./build.ts";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";

test("the built main.js calls the background entrypoint's main", async () => {
  const root = mkdtempSync(path.join(tmpdir(), "background-"));
  mkdirSync(path.join(root, "entrypoints"));
  writeFileSync(
    path.join(root, "entrypoints", "background.ts"),
    "export default { kind: 'background', main(context) { globalThis.ranWith = context.isDev; } };"
  );
  const outDirectory = path.join(root, "out");
  await buildApp({
     root,
     outDirectory 
  });
  const built = readFileSync(path.join(outDirectory, "main.js"), "utf8");
  assert.match(built, /ranWith/u);
  assert.match(built, /process\.argv\.slice\(2\)/u);
});

test("a branch on __WINUI_DEV__ is dropped from the built bundle", async () => {
  const root = mkdtempSync(path.join(tmpdir(), "background-dev-"));
  mkdirSync(path.join(root, "entrypoints"));
  writeFileSync(path.join(root, "dev-only.ts"), "export const DEV_ONLY_MARKER = 'dev-only-marker-text';");
  writeFileSync(
    path.join(root, "entrypoints", "background.ts"),
    "export default { kind: 'background', async main() { if (__WINUI_DEV__) { await import('../dev-only.ts'); } } };"
  );
  const outDirectory = path.join(root, "out");
  await buildApp({
     root,
     outDirectory 
  });
  assert.doesNotMatch(readFileSync(path.join(outDirectory, "main.js"), "utf8"), /dev-only-marker-text/u);
});
