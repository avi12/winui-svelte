import { withoutFollower } from "#src/vite/plugins/component-state/without-follower.js";
import assert from "node:assert/strict";
import { globSync, readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";

// An app that ships carries nothing of what follows a component through its
// saves: no module of the package calls the slot once a build has read it.

const SOURCE = path.join(import.meta.dirname, "..", "..", "..");
const CALL = /(?:followedLinker|followedLink|linkFollower)\(/u;
const SWAP_FOLDER = `dev${path.sep}component-swap${path.sep}`;

const files = globSync("**/*.ts", { cwd: SOURCE }).filter(file => {
  const isAsking = !file.startsWith(SWAP_FOLDER) && !file.endsWith(".test.ts");
  return isAsking && CALL.test(readFileSync(path.join(SOURCE, file), "utf8"));
});

test("the package has modules that ask the slot", () => {
  assert.ok(files.length > 0);
});

for (const file of files) {
  test(`${file} asks the slot nothing in an app that ships, and keeps its lines`, () => {
    const code = readFileSync(path.join(SOURCE, file), "utf8");
    const shipped = withoutFollower(code);
    assert.ok(shipped !== null);
    assert.doesNotMatch(shipped, CALL);
    assert.equal(shipped.split("\n").length, code.split("\n").length);
  });
}

test("a module that asks nothing of the slot is left as it is", () => {
  assert.equal(withoutFollower("export const linkFollower = () => 1;\nlinkFollower();\n"), null);
});
