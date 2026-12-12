import { missingPrebuilts, warningOf } from "./prebuilt-binaries.ts";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";

test("a platform whose listed binary is absent is named with how to get it", () => {
  const root = mkdtempSync(path.join(tmpdir(), "prebuilt-"));
  try {
    writeFileSync(
      path.join(root, "package.json"), JSON.stringify({
      files: ["dist", "a/lib.win32-x64-msvc.node", "a/lib.win32-arm64-msvc.node", "s/server.arm64.exe"]
    })
    );
    writeFileSync(path.join(root, "lib.win32-x64-msvc.node"), "");
    const [missing] = missingPrebuilts(root);
    assert.equal(missing?.platform, "x64");
    assert.deepEqual(missingPrebuilts(root).map(entry => entry.platform).sort(), ["arm64", "x64"]);
    assert.match(
      warningOf({
      platform: "arm64",
      files: ["s/server.arm64.exe"]
    }), /arm64.*native CI workflow/u
    );
  } finally {
    rmSync(root, {
      recursive: true,
      force: true
    });
  }
});
