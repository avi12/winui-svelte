import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";

import { pictureGlob, skippedGlob } from "./project-files.ts";

test("the picture table answers by name and as a glob, and VS Code reads it", () => {
  assert.match(pictureGlob(), /\{png,.*ico\}/u);
  assert.match(skippedGlob(), /node_modules/u);
  const ide = path.resolve(import.meta.dirname, "../../..");
  for (const file of ["vscode/utils/previews/picture-completions.ts", "vscode/utils/convert/convert-commands.ts"]) {
    assert.match(readFileSync(path.join(ide, file), "utf8"), /project\/project-files\.ts/u, file);
  }
});
