import assert from "node:assert/strict";
import { test } from "node:test";
import { batchesOf, HOOK_SCRIPT, isFixable, namesOf, partiallyStaged } from "#scripts/hooks/staged.ts";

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

test("many files are split into command lines under the limit, in order", () => {
  const files = Array.from({ length: 400 }, (_, i) => `src/components/generated/Component${i}.svelte`);
  const batches = batchesOf({ files });
  assert.ok(batches.length > 1, "a commit of hundreds of files takes several command lines");
  assert.deepEqual(batches.flat(), files, "every file once, in order");
  const longest = Math.max(...batches.map(batch => batch.map(file => JSON.stringify(file)).join(" ").length));
  assert.ok(longest <= 6000);
});

test("a few files take one command line", () => {
  assert.deepEqual(batchesOf({ files: ["a.ts", "b.ts"] }), [["a.ts", "b.ts"]]);
});
