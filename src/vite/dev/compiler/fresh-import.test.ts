import { freshImporter, importedFiles } from "./fresh-import.ts";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";

test("an entry's files are itself and what it reaches by relative imports", () => {
  const folder = mkdtempSync(path.join(tmpdir(), "winui-host-"));
  const entry = path.join(folder, "main.ts");
  writeFileSync(entry, "import { a } from \"./a.ts\";\nimport \"node:path\";\n");
  writeFileSync(path.join(folder, "a.ts"), "export const a = await import(\"./b.ts\");\n");
  writeFileSync(path.join(folder, "b.ts"), "export const b = 1;\n");
  try {
    assert.deepEqual([...importedFiles(entry)].map(file => path.basename(file)), ["main.ts", "a.ts", "b.ts"]);
  } finally {
    rmSync(folder, {
      recursive: true,
      force: true
    });
  }
});

test("a fresh import evaluates a changed file the entry only reaches through another", async () => {
  const folder = mkdtempSync(path.join(tmpdir(), "winui-fresh-"));
  const entry = path.join(folder, "entry.mjs");
  const deep = path.join(folder, "deep.mjs");
  writeFileSync(entry, "export { value } from \"./middle.mjs\";\n");
  writeFileSync(path.join(folder, "middle.mjs"), "export { value } from \"./deep.mjs\";\n");
  writeFileSync(deep, "export const value = 1;\n");
  const importAnew = freshImporter("winui-fresh-test");
  try {
    const before = await importAnew({
      entry,
      files: importedFiles(entry)
    });
    writeFileSync(deep, "export const value = 2;\n");
    const after = await importAnew({
      entry,
      files: importedFiles(entry)
    });
    assert.deepEqual([before, after].map(module => ({ ...Object(module) })), [{ value: 1 }, { value: 2 }]);
  } finally {
    rmSync(folder, {
      recursive: true,
      force: true
    });
  }
});
