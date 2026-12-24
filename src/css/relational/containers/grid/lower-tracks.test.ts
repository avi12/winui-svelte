import { resolveRelationalSelectors } from "#src/css/relational/relational.js";
import assert from "node:assert/strict";
import { test } from "node:test";

// Each child with the rule its generated class carries, and the grid's own.
function resolve({ markup, css }: {
  markup: string;
  css: string;
}) {
  const { source, diagnostics } = resolveRelationalSelectors({
    source: `${markup}\n<style>\n${css}\n</style>`,
    file: "t.svelte"
  });
  const rules = new Map([...source.matchAll(/:where\(\.(wsc-\d+)\) \{ ([^}]*); \}/gu)].map(([, name = "", body = ""]) => [name, body]));
  const lines = [...source.matchAll(/class="(\w+)( [^"]*)?"/gu)].map(([, name = "", generated = ""]) => (
    [name, generated.trim().split(" ").map(each => rules.get(each) ?? "").join("; ")] as const
  ));
  return {
    source,
    lines: Object.fromEntries(lines),
    message: diagnostics[0]?.message ?? ""
  };
}

const CARDS = "<grid class=\"page\"><border class=\"head\"/><border class=\"side\"/><border class=\"main\"/></grid>";
const CELLS = "<grid class=\"page\"><border class=\"a\"/><border class=\"b\"/><border class=\"c\"/></grid>";

test("named areas become the rows and columns of the children that name them", () => {
  const { lines, message, source } = resolve({
    markup: CARDS,
    css: `.page { display: grid; grid-template-columns: 200px 1fr; grid-template-areas: "head head" "side main" }
.head { grid-area: head }
.side { grid-area: side }
.main { grid-area: main }`
  });
  assert.equal(message, "");
  assert.deepEqual(lines, {
    page: "grid-template-columns: 200px 1fr; grid-template-rows: auto auto",
    head: "grid-column: 1 / span 2",
    side: "grid-row: 2",
    main: "grid-row: 2; grid-column: 2"
  });
  assert.doesNotMatch(source, /grid-area|template-areas/u);
});

test("grid-template writes areas, sizes and columns at once, and an area gives its edges names", () => {
  const { lines, message } = resolve({
    markup: CARDS,
    css: `.page { grid-template: "head head" 40px "side main" 1fr / auto 1fr }
.head { grid-area: head }
.side { grid-row: side; grid-column: side }
.main { grid-column: main-start / main-end; grid-row: head-end / -1 }`
  });
  assert.equal(message, "");
  assert.deepEqual(lines, {
    page: "grid-template-columns: auto 1fr; grid-template-rows: 40px 1fr",
    head: "grid-column: 1 / span 2",
    side: "grid-row: 2",
    main: "grid-row: 2; grid-column: 2"
  });
});

test("named and negative lines are the numbers they stand for, and the names leave the tracks", () => {
  const { lines, message } = resolve({
    markup: CELLS,
    css: `.page { grid-template-columns: [full-start] 20px [text-start] 1fr [text-end] 20px [full-end] }
.a { grid-column: 1 / -1 }
.b { grid-column: text }
.c { grid-column: span 2 / full-end }`
  });
  assert.equal(message, "");
  assert.deepEqual(lines, {
    page: "grid-template-columns: 20px 1fr 20px",
    a: "grid-column: 1 / span 3",
    b: "grid-column: 2",
    c: "grid-column: 2 / span 2"
  });
});

test("grid-auto-flow places the children and lists the rows they need, sized in turn", () => {
  const { lines, message, source } = resolve({
    markup: CELLS,
    css: ".page { grid-template-columns: 1fr 1fr; grid-auto-flow: row; grid-auto-rows: 40px 60px }"
  });
  assert.equal(message, "");
  assert.deepEqual(lines, {
    page: "grid-template-columns: 1fr 1fr; grid-template-rows: 40px 60px",
    a: "",
    b: "grid-column: 2",
    c: "grid-row: 2"
  });
  assert.doesNotMatch(source, /grid-auto/u);
});

test("a column flow adds columns", () => {
  const { lines } = resolve({
    markup: CELLS,
    css: ".page { grid: 1fr 1fr / auto-flow 80px }"
  });
  assert.deepEqual(lines, {
    page: "grid-template-columns: 80px 80px; grid-template-rows: 1fr 1fr",
    a: "",
    b: "grid-row: 2",
    c: "grid-column: 2"
  });
});

test("justify-content and align-content become tracks around the ones the grid has, and move the children past them", () => {
  const { lines, message } = resolve({
    markup: CELLS,
    css: `.page { grid-template-columns: 40px 40px; place-content: center space-between }
.b { grid-column: 2 }
.c { grid-column: 1 / span 2 }`
  });
  assert.equal(message, "");
  assert.deepEqual(lines, {
    page: "grid-template-columns: 40px 1fr 40px; grid-template-rows: 1fr auto 1fr",
    a: "grid-row: 2",
    b: "grid-row: 2; grid-column: 3",
    c: "grid-row: 2; grid-column: 1 / span 3"
  });
});

test("tracks that share the room leave none to distribute", () => {
  const { lines, message } = resolve({
    markup: CELLS,
    css: ".page { grid-template-columns: 1fr 40px; justify-content: center }\n.b { grid-column: 2 }"
  });
  assert.equal(message, "");
  assert.deepEqual(lines, {
    page: "grid-template-columns: 1fr 40px",
    a: "",
    b: "grid-column: 2",
    c: ""
  });
});

test("a grid with none of it stays as it is written", () => {
  const css = ".page { grid-template-columns: 1fr 1fr }\n.b { grid-column: 2 }";
  assert.ok(
    resolve({
    markup: CELLS,
    css
  }).source.includes(css)
  );
});

test("a child in an {#each} takes an area", () => {
  const markup = "<grid class=\"page\">{#each items as item}<border class=\"a\"/>{/each}</grid>";
  const named = resolve({
    markup,
    css: ".page { grid-template-areas: \"x y\" }\n.a { grid-area: y }"
  });
  assert.equal(named.message, "");
  assert.equal(named.lines["a"], "grid-column: 2");
});

test("the flow of children the build cannot count is left to the window, with the names resolved", () => {
  const markup = "<grid class=\"page\">{#each items as item}<border class=\"a\"/>{/each}<border class=\"b\"/></grid>";
  const css = ".page { grid-template-columns: 1fr 1fr; grid-auto-flow: row }";
  assert.ok(
    resolve({
    markup,
    css
  }).source.includes(css)
  );
  const named = resolve({
    markup,
    css: ".page { grid-template-columns: [x] 1fr [y] 1fr; grid-auto-flow: row dense; grid-auto-rows: 40px }\n.a { grid-column: span 2 }\n.b { grid-column: x }"
  });
  assert.equal(named.message, "");
  assert.deepEqual(named.lines, {
    page: "grid-template-columns: 1fr 1fr; grid-auto-flow: row dense; grid-auto-rows: 40px",
    a: "grid-column: span 2",
    b: "grid-column: 1"
  });
  assert.match(
    resolve({
    markup,
    css: ".page { grid-template-columns: 40px 40px; grid-auto-flow: row; justify-content: center }"
  }).message, /<grid> \(line 1\) places its children as they come/u
  );
});

test("the last line of a grid with as many tracks as fit is the window's, and any other from the end is not known", () => {
  const markup = "<grid class=\"page\"><border class=\"a\"/><border class=\"b\"/></grid>";
  const template = ".page { grid-template-columns: repeat(auto-fill, minmax(100px, 1fr)) }";
  const { lines, message } = resolve({
    markup,
    css: `${template}\n.a { grid-column: 1 / -1 }`
  });
  assert.equal(message, "");
  assert.deepEqual(lines, {
    page: "grid-template-columns: repeat(auto-fill, minmax(100px, 1fr))",
    a: "grid-column: 1 / span 1000",
    b: ""
  });
  assert.match(
    resolve({
    markup,
    css: `${template}\n.a { grid-column: -4 }`
  }).message, /so there is no line -4/u
  );
});

test("a declaration a plain grid shares with a resolved one still places its child", () => {
  const { lines, message } = resolve({
    markup: `${CELLS}<grid class="plain"><border class="b"/></grid>`,
    css: ".page { grid-template-columns: [x] 40px [y] 40px }\n.b { grid-column: 2 }\n.a { grid-column: y }"
  });
  assert.equal(message, "");
  assert.equal(lines["b"], "grid-column: 2");
});

test("what cannot be read or found is an error at the declaration", () => {
  const cases = [
    [".page { grid-template-areas: \"a a\" \"b\" }", /grid-template-areas: expected one string for each row/u],
    [".page { grid-template-areas: \"a b\" \"b a\" }", /the cells named a are not one rectangle/u],
    [".page { grid-template-areas: \"a b\" }\n.a { grid-area: c }", /grid-area: "c": the grid's rows has no line or area named c/u],
    [".page { grid-auto-flow: sideways }", /grid-auto-flow: expected row, column, dense/u],
    [".page { grid-template-columns: 1fr 1fr }\n.a { grid-column: -9 }", /so there is no line -9/u]
  ] as const;
  for (const [css, pattern] of cases) {
    assert.match(
      resolve({
        markup: CELLS,
        css
      }).message, pattern
    );
  }
});
