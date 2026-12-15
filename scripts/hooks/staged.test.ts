import assert from "node:assert/strict";
import { test } from "node:test";
import { HOOK_SCRIPT, isFixable, namesOf, partiallyStaged } from "#scripts/hooks/staged.ts";

test("the fixers take TypeScript, Svelte and JavaScript files only", () => {
  assert.deepEqual(["a.ts", "b.svelte", "c.js", "d.mjs", "e.md", "f.json", "Makefile"].filter(isFixable), ["a.ts", "b.svelte", "c.js", "d.mjs"]);
});

test("a file staged and also changed in the working tree is partially staged", () => {
  assert.deepEqual(
    partiallyStaged({
    staged: ["a.ts", "b.ts"],
    unstaged: ["b.ts", "c.ts"]
  }), ["b.ts"]
  );
});

test("git's NUL-separated names split, with no empty name", () => {
  assert.deepEqual(namesOf("a b.ts\0c.ts\0"), ["a b.ts", "c.ts"]);
  assert.deepEqual(namesOf(""), []);
});

test("the installed hook runs the repository's script", () => {
  assert.match(HOOK_SCRIPT, /^#!\/bin\/sh\n/u);
  assert.match(HOOK_SCRIPT, /scripts\/hooks\/pre-commit\.ts/u);
});
