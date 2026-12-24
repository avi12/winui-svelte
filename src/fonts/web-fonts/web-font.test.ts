import { registerWebFont } from "./web-font.ts";
import { fontFamilySource } from "#src/fonts/font-spelling.js";
import assert from "node:assert/strict";
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, test } from "node:test";

// Real files through the system's DirectWrite: the test face packed both ways.

const FIXTURES = path.join(import.meta.dirname, "..", "..", "..", "test", "fixtures");
const FOLDER = mkdtempSync(path.join(tmpdir(), "winui-web-font-"));
const TRUETYPE = "00010000";
const SIGNATURE_LENGTH = 4;

after(() => {
  rmSync(FOLDER, {
    recursive: true,
    force: true
  });
});

for (const extension of ["woff", "woff2"]) {
  test(`the font in a .${extension} is unpacked, once, and its family is spelled as that file`, () => {
    const folder = path.join(FOLDER, extension);
    const font = {
      family: "Winui Test Face",
      source: path.join(FIXTURES, `winui-test-face.${extension}`),
      folder
    };
    const file = registerWebFont(font);
    assert.equal(readFileSync(file).toString("hex", 0, SIGNATURE_LENGTH), TRUETYPE);
    assert.equal(registerWebFont(font), file);
    assert.deepEqual(readdirSync(folder), [path.basename(file)]);
    assert.equal(fontFamilySource("Winui Test Face, Arial"), `ms-appx:///${file.replaceAll("\\", "/")}#Winui Test Face, Arial`);
  });
}

test("a TrueType font under a web font's name is used as it is, and a broken file is an error", () => {
  const renamed = path.join(FOLDER, "renamed.woff2");
  writeFileSync(renamed, readFileSync(path.join(FIXTURES, "winui-test-face.ttf")));
  assert.equal(
    registerWebFont({
    family: "Renamed",
    source: renamed,
    folder: FOLDER
  }), renamed
  );
  const broken = path.join(FOLDER, "broken.woff2");
  writeFileSync(broken, "wOF2 and nothing else");
  assert.throws(() => registerWebFont({
    family: "Broken",
    source: broken,
    folder: FOLDER
  }));
  assert.throws(() => registerWebFont({
    family: "Missing",
    source: path.join(FOLDER, "missing.woff2"),
    folder: FOLDER
  }), /font file for "Missing" not found/u);
});
