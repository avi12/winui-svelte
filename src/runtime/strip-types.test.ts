import assert from "node:assert/strict";
import { test } from "node:test";
import { stripTypes } from "#src/runtime/strip-types.js";

const SOURCE = `import { used, unused } from "values";
import type { Shape } from "types";

export function count(shape: Shape) {
  $effect(() => {
    used;
  });
  if (false) {
    used(shape as unknown);
  }
}
`;

test("types go, and nothing else does", () => {
  const code = stripTypes(SOURCE);
  assert.doesNotMatch(code, /Shape|unknown/u);
  assert.match(code, /unused/u, "an import only markup might use stays");
  assert.match(code, /\$effect\(\(\) => \{\s*used;/u, "a statement with no visible effect stays");
  assert.match(code, /if \(false\) \{\s*used\(shape/u, "a branch never taken stays");
});

test("using declarations and import attributes stay as they are written", () => {
  const code = stripTypes(
                 `import tip from "./tip.txt" with { type: "text" };
export { default as data } from './data.json' with { type: 'json' };
export async function run(open: (name: string) => AsyncDisposable, using: unknown[]) {
  using file = open(tip as string), other: Disposable = open("other");
  const kept = 1;
  await using link = open("link");
  for (using item of using as Disposable[]) {
    open(item);
  }
  for (await using later of [link]) {
    open(later);
  }
  return ["using words = here", using.length, kept, other, file];
}
`
               );
  assert.match(code, /from "\.\/tip\.txt" with \{ type: "text" \}/u);
  assert.match(code, /from ["']\.\/data\.json["'] with \{ type: 'json' \}/u);
  assert.match(code, /\busing file = open\(tip[^,]*\), other\s*= open\("other"\);/u);
  assert.match(code, /const kept = 1;/u);
  assert.match(code, /await using link = open\("link"\)/u);
  assert.match(code, /for \(using item of using/u);
  assert.match(code, /for \(await using later of \[link\]\)/u);
  assert.match(code, /"using words = here", using\.length/u);
  assert.doesNotMatch(code, /bun:|__winui/u);
});
