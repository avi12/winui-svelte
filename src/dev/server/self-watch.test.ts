import { watchOwnFiles } from "./self-watch.ts";
import assert from "node:assert/strict";
import { mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { pathToFileURL } from "node:url";

test("a package file the thread loaded counts as changed only when its content differs, whatever the slashes and case it is named with", async () => {
  const folder = realpathSync.native(mkdtempSync(path.join(tmpdir(), "winui-self-watch-")));
  const file = path.join(folder, "loaded.mjs");
  writeFileSync(file, "export const value = 1;\n");
  const own = watchOwnFiles({
    entry: file,
    folders: () => [folder]
  });
  try {
    await import(pathToFileURL(file).href);
    const named = file.replaceAll("\\", "/").toUpperCase();
    assert.equal(own.hasChanged([named]), false);
    // A build that rewrites a file with the same content changes nothing
    writeFileSync(file, "export const value = 1;\n");
    assert.equal(own.hasChanged([named]), false);
    writeFileSync(file, "export const value = 2;\n");
    assert.equal(own.hasChanged([named]), true);
    assert.equal(own.hasChanged([path.join(folder, "never-loaded.mjs")]), false);
  } finally {
    rmSync(folder, {
      recursive: true,
      force: true
    });
  }
});
