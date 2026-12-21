import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { pathToFileURL } from "node:url";

// In dev a package rebuild rebuilds the module graph in place, which evaluates
// the background's runner again: the app's `main` still runs once, since a
// second one is a second instance of the app (and a single-instance app ends it).
test("the background's main runs once, however often its runner is evaluated", async () => {
  const folder = mkdtempSync(path.join(tmpdir(), "run-background-"));
  const counter = Symbol.for("run-background.test.mains");
  const entry = path.join(folder, "background.mjs");
  writeFileSync(entry, `export default { main() { globalThis[Symbol.for("run-background.test.mains")] = (globalThis[Symbol.for("run-background.test.mains")] ?? 0) + 1; } };\n`);
  const runner = pathToFileURL(path.join(import.meta.dirname, "run-background.ts")).href;
  const argv = process.argv;
  process.argv = [argv[0] ?? "", runner, entry, "--dev"];
  try {
    await import(`${runner}?first`);
    await import(`${runner}?again`);
  } finally {
    process.argv = argv;
    rmSync(folder, {
      recursive: true,
      force: true
    });
  }

  assert.equal(Object.getOwnPropertyDescriptor(globalThis, counter)?.value, 1);
});
