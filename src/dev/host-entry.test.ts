import { hostModules } from "./host-entry.ts";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";

test("the host's modules are its entry and what it reaches by relative imports", () => {
  const folder = mkdtempSync(path.join(tmpdir(), "winui-host-"));
  const entry = path.join(folder, "main.ts");
  writeFileSync(entry, "import { a } from \"./a.ts\";\nimport \"node:path\";\n");
  writeFileSync(path.join(folder, "a.ts"), "export const a = await import(\"./b.ts\");\n");
  writeFileSync(path.join(folder, "b.ts"), "export const b = 1;\n");
  try {
    assert.deepEqual([...hostModules(entry)].map(file => path.basename(file)), ["main.ts", "a.ts", "b.ts"]);
  } finally {
    rmSync(folder, {
      recursive: true,
      force: true
    });
  }
});
