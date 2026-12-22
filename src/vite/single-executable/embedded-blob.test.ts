import { setBlobFuse } from "./embedded-blob.ts";
import assert from "node:assert/strict";
import { test } from "node:test";

const FUSE = "NODE_SEA_FUSE_fce680ab2cc467b6e072b8b5df1996b2:";

test("the flag is set in place", () => {
  const image = Buffer.from(`before ${FUSE}0 after`);
  setBlobFuse(image);
  assert.equal(image.toString(), `before ${FUSE}1 after`);
});

for (const [name, text] of [
  ["has no flag", "a program"],
  ["already holds a script", `${FUSE}1`],
  ["has the flag twice", `${FUSE}0 ${FUSE}0`]
] as const) {
  test(`a program that ${name} is refused`, () => {
    assert.throws(() => setBlobFuse(Buffer.from(text)), /cannot hold an embedded script/u);
  });
}
