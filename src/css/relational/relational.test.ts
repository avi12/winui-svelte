import { resolveRelationalSelectors } from "./relational.ts";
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

const LIST = "<stack-panel class=\"list\"><border class=\"item\"/><border class=\"item\"/><border class=\"item\"/></stack-panel>";

test("a child combinator gives the matching elements a class and rewrites the selector", () => {
  const { source, diagnostics } = resolve({
    markup: LIST,
    css: ".list > .item { opacity: 0.5 }"
  });
  assert.deepEqual(diagnostics, []);
  assert.equal(source.match(/class="item wsc-1"/gu)?.length, 3);
  assert.match(source, /\.wsc-1:-winui-weight-0-2-0 \{ opacity: 0\.5 \}/u, "it counts as the two classes it was written with");
});

test(":first-child and :last-child pick one element each, and keep a state on the subject", () => {
  const { source, diagnostics } = resolve({
    markup: LIST,
    css: ".item:first-child:hover { opacity: 0.5 }\n.item:last-child { opacity: 0.1 }"
  });
  assert.deepEqual(diagnostics, []);
  assert.match(source, /<border class="item wsc-1"\/><border class="item"\/><border class="item wsc-2"\/>/u);
  assert.match(source, /\.wsc-1:hover:-winui-weight-0-3-0 \{/u);
});

test(":nth-child takes an+b, odd and even", () => {
  const { source } = resolve({
    markup: LIST,
    css: ".item:nth-child(2n+1) { opacity: 0.5 }\n.item:nth-child(2) { opacity: 0.2 }"
  });
  assert.match(source, /<border class="item wsc-1"\/><border class="item wsc-2"\/><border class="item wsc-1"\/>/u);
});

test("sibling combinators and :is() and :not() work on a static list", () => {
  const { source, diagnostics } = resolve({
    markup: "<stack-panel><border class=\"a\"/><border class=\"b\"/><border class=\"c\"/></stack-panel>",
    css: ".a + .b { opacity: 1 }\n.a ~ .c { opacity: 1 }\n:is(.a, .c):not(.x) { opacity: 1 }"
  });
  assert.deepEqual(diagnostics, []);
  assert.match(source, /<border class="a wsc-3"\/><border class="b wsc-1"\/><border class="c wsc-2 wsc-3"\/>/u);
});

test("a descendant selector reaches through blocks, and an element with no class gets one", () => {
  const { source, diagnostics } = resolve({
    markup: "<stack-panel class=\"card\">{#if true}<border><text-block/></border>{/if}</stack-panel>",
    css: ".card text-block { opacity: 1 }"
  });
  assert.deepEqual(diagnostics, []);
  assert.match(source, /<text-block class="wsc-1"\/>/u);
});

test("a position among siblings that an {#if}, a component or the root leaves open is an error", () => {
  for (const [markup, css] of [
    ["<stack-panel>{#if x}<border/>{/if}<border class=\"item\"/></stack-panel>", ".item:first-child { opacity: 1 }"],
    ["<stack-panel><Foo/><border class=\"item\"/></stack-panel>", ".item:first-child { opacity: 1 }"],
    ["<border class=\"item\"/>", ".item:last-child { opacity: 1 }"]
  ] as const) {
    const { diagnostics } = resolve({
      markup,
      css
    });
    assert.match(diagnostics.map(diagnostic => diagnostic.message).join(), /position is not fixed/u, markup);
  }
});

test("a class set by an expression is asked of the window, on the element itself and on another", () => {
  const { source, diagnostics } = resolve({
    markup: "<stack-panel class=\"list\" class:open={o}><border class={x}/></stack-panel>",
    css: ".list > .item:hover { opacity: 1 }\n.list.open > border { opacity: 1 }"
  });
  assert.deepEqual(diagnostics, []);
  assert.match(source, /\.wsc-1\.item:hover \{/u);
  assert.match(source, /class="list wsh-el-1@1" class:open=\{o\}/u);
  assert.match(source, /<border class=\{\[x, "wsc-1 wsc-2 wsh-if-wsh-on-2=1@1:\.open"\]\}\/>/u);
});

test("the state of an ancestor and of a sibling before it is asked of that element", () => {
  const { source, diagnostics } = resolve({
    markup: "<stack-panel class=\"list\"><check-box class=\"c\"/><text-block class=\"t\"/></stack-panel>",
    css: ".list:hover > .t { opacity: 1 }\n.c:checked + .t:not(:disabled) { opacity: 1 }"
  });
  assert.deepEqual(diagnostics, []);
  assert.match(source, /<stack-panel class="list wsh-el-1@1:hover">/u);
  assert.match(source, /<check-box class="c wsh-el-2@1:checked"\/>/u);
  assert.match(source, /class="t wsc-1 wsh-if-wsh-on-1=1@1:hover wsc-2 wsh-if-wsh-on-2=2@1:checked"/u);
  assert.match(source, /\.wsc-1:global\(\.wsh-on-1\):-winui-weight-0-3-0 \{/u);
});

test("the state of a component of the app's cannot be asked", () => {
  assert.match(
    resolve({
      markup: "<Card class=\"card\"><text-block class=\"t\"/></Card>",
      css: ".card:hover .t { opacity: 1 }"
    }).diagnostics[0]?.message ?? "", /component of the app's/u
  );
});

test("a component of the package is the element it writes", () => {
  const { source, diagnostics } = resolve({
    markup: "<script>import { Button, CheckBox, StackPanel } from \"winui-svelte/components\";</script><StackPanel class=\"list\"><Button/><CheckBox class=\"c\"/></StackPanel>",
    css: ".list > check-box:last-child { opacity: 1 }\n.list:has(:checked) button { opacity: 1 }"
  });
  assert.deepEqual(diagnostics, []);
  assert.match(source, /<CheckBox class="c wsc-1 wsh-el-2@1:checked"\/>/u);
  assert.match(source, /<Button class="wsc-2 wsh-if-wsh-on-2=2@1:checked"\/>/u);
});

test("a snippet's elements are inside the element it is rendered in or handed to", () => {
  const rendered = resolve({
    markup: "{#snippet row()}<border class=\"row\"/>{/snippet}<stack-panel class=\"list\">{@render row()}</stack-panel>",
    css: ".list > .row { opacity: 1 }"
  });
  assert.match(rendered.source, /<border class="row wsc-1"\/>/u);
  const handed = resolve({
    markup: "{#snippet row()}<border class=\"row\"/>{/snippet}<Rows class=\"list\" item={row}/>",
    css: ".list .row { opacity: 1 }"
  });
  assert.match(handed.source, /<border class="row wsc-1"\/>/u);
});

test("attributes and ids the markup writes are matched, and one an expression sets is an error", () => {
  const { source, diagnostics } = resolve({
    markup: "<stack-panel><border id=\"one\"/><text-box header=\"First name\"/></stack-panel>",
    css: "#one { opacity: 1 }\n[header~=\"name\"] { opacity: 1 }\n[header$=\"NAME\" i] { opacity: 1 }\n[header=name] { opacity: 1 }"
  });
  assert.deepEqual(diagnostics, []);
  assert.match(source, /<border class="wsc-1" id="one"\/>/u);
  assert.match(source, /<text-box class="wsc-2 wsc-3" header=/u);
  assert.match(
    resolve({
      markup: "<text-box header={x}/>",
      css: "[header] { opacity: 1 }"
    }).diagnostics[0]?.message ?? "", /sets header with an expression/u
  );
});

test("a rule after nested ones keeps its place, inside the at-rule it is in", () => {
  const { source, diagnostics } = resolve({
    markup: LIST,
    css: "@media (min-width: 9px) {\n.list { opacity: 1;\n> .item { opacity: 0.5 }\ncolor: red }\n}\n.item { opacity: 0.1 }"
  });
  assert.deepEqual(diagnostics, []);
  const css = source.slice(source.indexOf("<style>"));
  assert.match(css, /@media \(min-width: 9px\) \{\s*\.list \{ opacity: 1;\s*\} \.wsc-1:-winui-weight-0-2-0 \{ opacity: 0\.5\s+\}\s*\.list \{\s*color: red\s*\}\s*\}\s*\.item/u);
});

test(":is() and :where() leave out what nobody knows and say so; :not() does not", () => {
  const forgiven = resolve({
    markup: LIST,
    css: ":is(.item, :-moz-foo):hover { opacity: 1 }"
  });
  assert.match(forgiven.source, /\.wsc-1:hover/u);
  assert.deepEqual(forgiven.diagnostics.map(({ severity }) => severity), ["warning"]);
  assert.deepEqual(
    resolve({
      markup: LIST,
      css: ".item:nth-child(1):not(:-moz-foo) { opacity: 1 }"
    }).diagnostics.map(({ severity }) => severity), ["error"]
  );
});

test("a component with no relational selector is left alone", () => {
  const input = `${LIST}\n<style>\n.item { opacity: 1 }\n</style>`;
  assert.equal(
    resolveRelationalSelectors({
      source: input,
      file: "t.svelte"
    }).source, input
  );
});

test("a rule nested in another is flattened first, then matched against the markup", () => {
  const { source, diagnostics } = resolve({
    markup: LIST,
    css: ".list { opacity: 1; > .item { opacity: 0.5; &:hover { opacity: 0.2 } } }"
  });
  assert.deepEqual(diagnostics, []);
  assert.equal(source.match(/class="item wsc-1 wsc-2"/gu)?.length, 3);
  assert.match(source, /\.list \{ opacity: 1;\s+\}/u);
  assert.match(source, /:-winui-weight-0-2-0 \{ opacity: 0\.5;\s+\}/u);
  assert.match(source, /:hover:-winui-weight-0-3-0 \{ opacity: 0\.2\s+\}/u);
});

test("a nested rule that needs no markup stays where it is", () => {
  const { source } = resolve({
    markup: LIST,
    css: ".item { opacity: 1; &:hover { opacity: 0.5 } }"
  });
  assert.match(source, /&:hover \{ opacity: 0\.5 \}/u);
});

test("@scope is written out under its root and matched", () => {
  const { source, diagnostics } = resolve({
    markup: "<stack-panel class=\"card\"><border class=\"title\"/></stack-panel><border class=\"title\"/>",
    css: "@scope (.card) { :scope { opacity: 1 } .title { opacity: 0.5 } }"
  });
  assert.deepEqual(diagnostics, []);
  assert.doesNotMatch(source, /@scope/u);
  assert.match(source, /\.card \{\s*opacity: 1\s*\}/u);
  assert.match(source, /<stack-panel class="card"><border class="title wsc-1"\/><\/stack-panel><border class="title"\/>/u);
});

test("an @scope limit leaves out what is under the limit", () => {
  const { source } = resolve({
    markup: "<stack-panel class=\"card\"><border class=\"title\"/><border class=\"slot\"><border class=\"title\"/></border></stack-panel>",
    css: "@scope (.card) to (.slot) { .title { opacity: 0.5 } }"
  });
  assert.match(source, /<border class="title wsc-1"\/><border class="slot"><border class="title"\/><\/border>/u);
});

test("an @scope without a root is an error", () => {
  const { diagnostics } = resolve({
    markup: LIST,
    css: "@scope { .item { opacity: 1 } }"
  });
  assert.match(diagnostics[0]?.message ?? "", /@scope must be written/u);
});
