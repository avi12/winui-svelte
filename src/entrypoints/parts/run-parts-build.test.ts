import { buildApp } from "#src/vite/build.js";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { test } from "node:test";

const ENTRYPOINTS = pathToFileURL(path.resolve(import.meta.dirname, "..", "index.ts")).href;

test("a production bundle starts the parts and holds none of the sync code", async () => {
  const root = mkdtempSync(path.join(tmpdir(), "parts-build-"));
  mkdirSync(path.join(root, "entrypoints"));
  writeFileSync(
    path.join(root, "entrypoints", "background.ts"),
    [
      `import { defineBackground, definePart } from ${JSON.stringify(ENTRYPOINTS)};`,
      "const storage = definePart({ name: 'storage', start: () => 'storage-started-marker' });",
      "export default defineBackground({ parts: [storage] });"
    ].join("\n")
  );
  const outDirectory = path.join(root, "out");
  await buildApp({
    root,
    outDirectory
  });
  const built = readFileSync(path.join(outDirectory, "main.js"), "utf8");
  assert.match(built, /storage-started-marker/u);
  for (const marker of ["wiringSignature", "__winuiScope", "onDevSwap", "runPendingPart", "is pending", "swap-report", "noteUnswappable"]) {
    assert.doesNotMatch(built, new RegExp(marker, "u"), marker);
  }
});
