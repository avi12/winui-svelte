import assert from "node:assert/strict";
import { test } from "node:test";

import { describeResource } from "./resource-docs.ts";

test("a generated resource sentence spells an acronym run apart from its word", () => {
  const sentence = describeResource({
    name: "AccentAAFillColorDefaultBrush",
    kind: "Brush"
  });
  assert.match(sentence, /accent AA fill color default/u);
  assert.doesNotMatch(sentence, /aafill/u);
});
