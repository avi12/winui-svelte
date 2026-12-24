import { resolveRelationalSelectors } from "#src/css/relational/relational.js";
import assert from "node:assert/strict";
import { test } from "node:test";

function loweredFrom(css: string) {
  const { source, diagnostics } = resolveRelationalSelectors({
    source: `<grid class="box"><border class="c"></border><border class="c d"></border></grid>\n<style>${css}</style>`,
    file: "t.svelte"
  });
  assert.deepEqual(diagnostics, []);
  return source;
}

test("a container's children are lowered from math that is worked out", () => {
  assert.match(loweredFrom(".box { display: flex } .c { flex: calc(1 + 1) }"), /grid-template-columns: 2fr 2fr/u);
});

test("a keyword is what the property is where nothing sets it", () => {
  assert.match(loweredFrom(".box { display: flex } .c { flex: 1 } .d { flex: unset }"), /grid-template-columns: 1fr auto/u);
});

test("a custom property with one value on :root stands for it, and is gone when nothing else reads it", () => {
  const source = loweredFrom(":root { --place: center } .box { display: flex; align-items: var(--place) }");
  assert.match(source, /align-self: center/u);
  assert.doesNotMatch(source, /--place/u);
});
