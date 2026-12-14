import assert from "node:assert/strict";
import { test } from "node:test";

import { PICTURE_FONT as frameworkFont } from "intellij-svelte/language";
import { PICTURE_FONT as sharedFont } from "winui-svelte-ide/previews/picture-font.ts";

test("the shared picture font is the framework's, so a picture reads the same in both editors", () => {
  assert.equal(sharedFont, frameworkFont);
});
