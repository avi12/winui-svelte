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

test(":has() picks the elements whose markup holds a match", () => {
  const { source, diagnostics } = resolve({
    markup: "<border class=\"a\"><grid><text-block class=\"title\"/></grid></border><border class=\"a\"/>",
    css: ".a:has(.title) { opacity: 1 }\n.a:has(> text-block) { opacity: 1 }"
  });
  assert.deepEqual(diagnostics, []);
  assert.match(source, /<border class="a wsc-1"><grid>/u);
  assert.match(source, /<border class="a"\/>/u);
  assert.doesNotMatch(source, /wsc-2"/u);
});

test(":has() of content that is only sometimes there is an error", () => {
  const css = ".a:has(.title) { opacity: 1 }";
  assert.match(
    messageOf({
    markup: "<border class=\"a\">{#if x}<text-block class=\"title\"/>{/if}</border>",
    css
  }), /only sometimes/u
  );
  assert.match(
    messageOf({
    markup: "<border class=\"a\">{#if x}{@render row()}{/if}</border>",
    css
  }), /does not write/u
  );
  assert.match(
    messageOf({
    markup: "<border class=\"a\"/>",
    css: ".a:has(+ .b) { opacity: 1 }"
  }), /siblings and chains/u
  );
});

test(":has() with a state marks the owner and the descendants it listens to", () => {
  const { source, diagnostics } = resolve({
    markup: "<border class=\"card\">{#if x}<check-box/>{/if}</border>",
    css: ".card:has(:checked) { opacity: 1 }"
  });
  assert.deepEqual(diagnostics, []);
  assert.match(source, /<border class:wsh-on-1=\{false\} class="card wsh-owner-1">/u);
  assert.match(source, /<check-box class="wsh-source-checked-1"\/>/u);
  assert.match(source, /\.wsh-on-1 \{ opacity: 1 \}/u);
});

test(":has() with a state refuses what it cannot hear", () => {
  const markup = "<border class=\"card\"><check-box/></border>";
  assert.match(
    messageOf({
    markup,
    css: ".card:has(:checked) text-block { opacity: 1 }"
  }), /only on the element the rule styles/u
  );
  assert.match(
    messageOf({
    markup,
    css: ".card:has(:checked, check-box) { opacity: 1 }"
  }), /in every selector/u
  );
});
