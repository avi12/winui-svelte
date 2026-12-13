import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";

import { isPictureFile, pictureGlob, skippedGlob } from "./project-files.ts";

test("the picture table answers by name and as a glob, and both plugins read it", () => {
  assert.equal(isPictureFile("logo.PNG"), true);
  assert.equal(isPictureFile("notes.txt"), false);
  assert.match(pictureGlob(), /\{png,.*ico\}/u);
  assert.match(skippedGlob(), /node_modules/u);
  const ide = path.resolve(import.meta.dirname, "../../..");
  for (const file of ["webstorm-svelte/src/completion/picture-completion.ts", "vscode/utils/previews/picture-completions.ts", "webstorm-svelte/src/convert/svelte-files.ts", "vscode/utils/convert/convert-commands.ts"]) {
    assert.match(readFileSync(path.join(ide, file), "utf8"), /project\/project-files\.ts/u, file);
  }
});
