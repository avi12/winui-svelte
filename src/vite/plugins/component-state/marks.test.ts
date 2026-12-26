import { codeLine, KEEPER_END, keeperImport, keeperStart, sitesLine, withoutStateKeeping } from "./marks.ts";
import assert from "node:assert/strict";
import { test } from "node:test";

const PLAIN = `import * as $ from "svelte/internal/client";
export default function App() {
  let count = $.tag($.state(0), "count");
  let rows = $.tag_proxy($.proxy(make(1, (x) => x)), "rows");
}
`;

function keeping({ label, expression }: { label: string; expression: string }) {
  const start = keeperStart({
    keeper: "$$keepState",
    fields: `"label":"${label}","signature":"a(b)"`
  });
  return `${start}${expression}${KEEPER_END}`;
}

const KEPT = `import * as $ from "svelte/internal/client";
export default function App() {
  let count = $.tag(${keeping({
    label: "count",
    expression: "$.state(0)"
  })}, "count");
  let rows = $.tag_proxy(${keeping({
    label: "rows",
    expression: "$.proxy(make(1, (x) => x))"
  })}, "rows");
}
${sitesLine({
  component: "(App[$.HMR]?.fn ?? App)",
  sites: "[[1,0,\"Button\",\"a\",\"b\"]]"
})}${codeLine({
  component: "(App[$.HMR]?.fn ?? App)",
  hash: "0a1b",
  imports: ["$"]
})}${keeperImport({
  names: "keepMade as $$keepMade, keepState as $$keepState",
  runtimeImport: "C:/package/dist/dev/component-swap/keep.js"
})}`;

test("a module with the state keeping is, without it, the module of a build that has none", () => {
  assert.notEqual(KEPT, PLAIN);
  assert.equal(withoutStateKeeping(KEPT), PLAIN);
});

test("a module with no state keeping is left as it is", () => {
  assert.equal(withoutStateKeeping(PLAIN), PLAIN);
});
