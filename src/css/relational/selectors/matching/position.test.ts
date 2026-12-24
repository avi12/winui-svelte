import { resolveRelationalSelectors } from "#src/css/relational/relational.js";
import assert from "node:assert/strict";
import { test } from "node:test";

function resolve({ markup, css }: {
  markup: string;
  css: string;
}) {
  return resolveRelationalSelectors({
    source: `${markup}\n<style>\n${css}\n</style>`,
    file: "t.svelte"
  });
}

// The elements a selector picks in markup whose elements each have an id, by the id.
function picked({ markup, selector }: {
  markup: string;
  selector: string;
}) {
  const { source, diagnostics } = resolve({
    markup,
    css: `${selector} { opacity: 1 }`
  });
  assert.deepEqual(diagnostics, [], selector);
  return [...source.matchAll(/<[a-z-]+ class="[^"]*wsc-1[^"]*" id="(\w+)"/gu)].map(([, id]) => id).join("");
}

// The expression a rule's class is turned on by for the items of a list.
function expressionOf({ markup, selector }: {
  markup: string;
  selector: string;
}) {
  const { source } = resolve({
    markup,
    css: `${selector} { opacity: 1 }`
  });
  return /class:wse-\d+=\{(?<expression>.*?)\} class=/u.exec(source)?.groups?.["expression"];
}

const MIXED = "<grid class=\"g\"><border class=\"x\" id=\"a\"/><button class=\"y\" id=\"b\"/><border class=\"y\" id=\"c\"/><button class=\"x\" id=\"d\"/><text-block class=\"z\" id=\"e\"/></grid>";

test("every positional pseudo-class counts among all siblings, one type or the listed ones", () => {
  for (const [selector, expected] of [
    [".g > :first-child", "a"],
    [".g > :last-child", "e"],
    ["border:first-of-type", "a"],
    ["border:last-of-type", "c"],
    [".g > :only-of-type", "e"],
    ["button:nth-of-type(2)", "d"],
    ["button:nth-last-of-type(2)", "b"],
    [".g > :nth-child(-n + 2)", "ab"],
    [".g > :nth-child(n + 4)", "de"],
    [".g > :nth-last-child(2n + 1)", "ace"],
    [".g > :nth-child(2 of .y)", "c"],
    [".g > :nth-child(even of .x, .y)", "bd"],
    [".g > :nth-last-child(1 of button)", "d"],
    [".y:nth-child(1)", ""]
  ] as const) {
    assert.equal(
      picked({
      markup: MIXED,
      selector
    }), expected, selector
    );
  }
});

test("what the siblings before it already settle needs no more", () => {
  const markup = "<grid><border id=\"a\" class=\"i\"/>{#if x}<border class=\"i\" id=\"b\"/>{/if}<border class=\"i\" id=\"c\"/></grid>";
  assert.equal(
    picked({
    markup,
    selector: "border:first-child:not(.b)"
  }), ""
  );
  assert.match(
    resolve({
    markup,
    css: ".i:nth-child(2) { opacity: 1 }"
  }).diagnostics[0]?.message ?? "", /position is not fixed/u
  );
});

test("a place among the items of a list is worked out from the index", () => {
  const rows = "<grid><border/>{#each rows as row, i (row.id)}<border class=\"row\"/>{/each}</grid>";
  for (const [selector, expected] of [
    [".row:nth-child(odd)", "(i + 1) % 2 === 0"],
    [".row:nth-child(3)", "i === 1"],
    [".row:nth-child(n + 4)", "i + -2 >= 0"],
    [".row:nth-child(-n + 3)", "i + -1 <= 0"],
    [".row:last-child", "(((items) => items?.length ?? items?.size ?? 0)(rows) - 1 - i) === 0"],
    [".row + .row", "i > 0"],
    ["border:not(.row) + .row", "i === 0"]
  ] as const) {
    assert.equal(
      expressionOf({
      markup: rows,
      selector
    }), expected, selector
    );
  }
});

test("a list with no index is given one, and several elements in an item are each counted", () => {
  const { source, diagnostics } = resolve({
    markup: "<grid>{#each rows as { name }}<text-block class=\"a\"/><text-block class=\"b\"/>{/each}</grid>",
    css: ".a:nth-child(4n + 1) { opacity: 1 }\n.b:nth-child(even) { opacity: 0.5 }\n.b:nth-child(odd) { opacity: 0.2 }"
  });
  assert.deepEqual(diagnostics, []);
  assert.match(source, /\{#each rows as \{ name \}, winuiIndex6\}/u);
  assert.match(source, /class:wse-1=\{\(2 \* winuiIndex6\) % 4 === 0\} class="a wsc-1"/u);
  assert.match(source, /<text-block class="b wsc-2"\/>/u, "each second element is even in every item");
});

test("what is in an {#if} follows what stands before the {#if}", () => {
  const { source, diagnostics } = resolve({
    markup: "<grid><check-box class=\"c\"/>{#if x}<text-block class=\"t\"/>{:else}<text-block class=\"e\"/>{/if}<border class=\"b\"/></grid>",
    css: ".c:checked + .t { opacity: 1 }\n.c + .e:nth-child(2) { opacity: 0.5 }\n.c ~ .b { opacity: 0.2 }"
  });
  assert.deepEqual(diagnostics, []);
  assert.match(source, /<text-block class="t wsc-1 wsh-if-wsh-on-1=2@1:checked"\/>/u);
  assert.match(source, /<text-block class="e wsc-2"\/>/u);
  assert.match(source, /<border class="b wsc-3"\/>/u);
  assert.match(
    resolve({
    markup: "<grid><check-box class=\"c\"/>{#if x}<text-block class=\"c\"/>{/if}<border class=\"b\"/></grid>",
    css: ".c + .b { opacity: 1 }"
  }).diagnostics[0]?.message ?? "", /what is next to it is not fixed/u
  );
});

test("a list made anew for each item is not counted from its end", () => {
  assert.match(
    resolve({
    markup: "<grid>{#each rows.filter(Boolean) as row}<border class=\"row\"/>{/each}</grid>",
    css: ".row:last-child { opacity: 1 }"
  }).diagnostics[0]?.message ?? "", /put the list in a variable/u
  );
});
