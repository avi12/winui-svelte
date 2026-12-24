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

function messageOf(input: Parameters<typeof resolve>[0]) {
  return resolve(input).diagnostics[0]?.message ?? "";
}

test(":has() picks the elements whose markup always holds a match", () => {
  const { source, diagnostics } = resolve({
    markup: "<border class=\"a\"><grid><text-block class=\"title\"/></grid></border><border class=\"a\"/>",
    css: ".a:has(.title) { opacity: 1 }\n.a:has(> text-block) { opacity: 1 }"
  });
  assert.deepEqual(diagnostics, []);
  assert.match(source, /<border class="a wsc-1"><grid>/u);
  assert.match(source, /<border class="a"\/>/u);
  assert.doesNotMatch(source, /wsc-2"/u);
});

test(":has() of content that comes and goes is asked of the window", () => {
  const { source, diagnostics } = resolve({
    markup: "<border class=\"a\">{#if x}<text-block class=\"title\"/>{/if}</border>",
    css: ".a:has(.title) { opacity: 1 }"
  });
  assert.deepEqual(diagnostics, []);
  assert.match(source, /<border class="a wsc-1 wsh-if-wsh-on-1=2@1 wsh-el-1">/u);
  assert.match(source, /<text-block class="title wsh-el-2@1"\/>/u);
  assert.match(source, /\.wsc-1:global\(\.wsh-on-1\) \{ opacity: 1 \}/u);
});

test(":has() of content this file does not write is an error", () => {
  assert.match(
    messageOf({
      markup: "<border class=\"a\">{#if x}{@render row()}{/if}</border>",
      css: ".a:has(.title) { opacity: 1 }"
    }), /does not write/u
  );
});

test(":has() takes chains and siblings", () => {
  const { source, diagnostics } = resolve({
    markup: "<grid class=\"g\"><border class=\"a\"/><border class=\"b\"><text-block class=\"c\"/></border></grid>",
    css: ".a:has(+ .b) { opacity: 1 }\n.a:has(~ .b > .c) { opacity: 1 }\n.g:has(> .b .c) { opacity: 1 }\n.b:has(~ .a) { opacity: 1 }"
  });
  assert.deepEqual(diagnostics, []);
  assert.match(source, /<grid class="g wsc-3">/u);
  assert.match(source, /<border class="a wsc-1 wsc-2"\/>/u);
  assert.match(source, /<border class="b">/u);
});

test(":has() with a state marks the owner and only the elements that can be in it", () => {
  const { source, diagnostics } = resolve({
    markup: "<border class=\"card\"><text-block/>{#if x}<check-box/>{/if}</border>",
    css: ".card:has(:checked) { opacity: 1 }"
  });
  assert.deepEqual(diagnostics, []);
  assert.match(source, /<border class="card wsc-1 wsh-if-wsh-on-1=2@1:checked wsh-el-1">/u);
  assert.match(source, /<text-block\/>/u);
  assert.match(source, /<check-box class="wsh-el-2@1:checked"\/>/u);
});

test("a state anywhere in the selector, mixed with what the markup decides", () => {
  const { source, diagnostics } = resolve({
    markup: "<border class=\"card\"><check-box/><text-block/></border>",
    css: ".card:has(:checked) text-block { opacity: 1 }\n.card:has(:checked, check-box) { opacity: 0.5 }\n.card:not(:has(:checked)) { opacity: 0.2 }"
  });
  assert.deepEqual(diagnostics, []);
  assert.match(source, /<text-block class="wsc-1 wsh-if-wsh-on-1=2@1:checked"\/>/u);
  assert.match(source, /<border class="card wsc-2 wsc-3 wsh-if-wsh-on-3=!2@1:checked wsh-el-1">/u, "one selector of the list always holds");
});

test("two elements that both come and go cannot be asked about at once", () => {
  assert.match(
    messageOf({
      markup: "<border class=\"card\">{#each x as y}<border class=\"row\"><check-box/>{#if y}<check-box class=\"b\"/>{/if}</border>{/each}</border>",
      css: ".card:has(.row:hover .b:checked) { opacity: 1 }"
    }), /two elements that come and go/u
  );
});
