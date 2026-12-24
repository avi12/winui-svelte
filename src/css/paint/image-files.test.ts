import { createImageFiles } from "./image-files.ts";
import assert from "node:assert/strict";
import { test } from "node:test";

function filesWith(existing: readonly string[]) {
  const warnings: string[] = [];
  const asked: string[] = [];
  const files = createImageFiles({
    exists(file) {
      asked.push(file);
      return existing.includes(file.replaceAll("\\", "/"));
    },
    warn(text) {
      warnings.push(text);
    }
  });
  return {
    files,
    warnings,
    asked
  };
}

test("a file is found from the root of the app, which the place of a sheet gives", () => {
  const { files, warnings, asked } = filesWith(["C:/app/src/ui/photo.png"]);
  files.add({
    base: "file:///C:/app/src/ui/Card.svelte-winui-css.js",
    sheet: "src/ui/Card.svelte"
  });
  assert.equal(files.addressOf("src/ui/photo.png"), "file:///C:/app/src/ui/photo.png");
  files.addressOf("src/ui/photo.png");
  assert.equal(asked.length, 1);
  assert.deepEqual(warnings, []);
});

test("in a built app a file is beside the bundle", () => {
  const { files } = filesWith(["C:/dist/photo.png"]);
  files.add({
    base: "file:///C:/dist/window.js",
    sheet: "src/ui/Card.svelte"
  });
  assert.equal(files.addressOf("src/ui/photo.png"), "file:///C:/dist/photo.png");
});

test("a file that is nowhere is said once, with where it was looked for", () => {
  const { files, warnings } = filesWith([]);
  files.add({
    base: "file:///C:/app/Card.js",
    sheet: "Card.svelte"
  });
  files.addressOf("photo.png");
  files.addressOf("photo.png");
  assert.equal(warnings.length, 1);
  assert.match(warnings[0] ?? "", /^the file photo\.png of a stylesheet was not found at C:\\app\\photo\.png/u);
});

test("an address that says where the file is stays, a path as a file address", () => {
  const { files } = filesWith([]);
  assert.equal(files.addressOf("https://example.com/a.png"), "https://example.com/a.png");
  assert.equal(files.addressOf("ms-appx:///a.png"), "ms-appx:///a.png");
  assert.equal(files.addressOf("C:\\pictures\\a b.png"), "file:///C:/pictures/a%20b.png");
});
