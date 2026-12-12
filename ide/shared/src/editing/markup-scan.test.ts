import assert from "node:assert/strict";
import { test } from "node:test";

import { codePointOf, isGlyphAttribute, labelOf } from "winui-svelte-ide/completions/glyph-table.ts";

import {
  scanAttributes,
  scanExpressionAttributes,
  scanShorthandAttributes,
  scanTags,
  stringBindings
} from "./markup-scan.ts";

test("a quoted attribute value is found with its position and its tag", () => {
  const text = '<FontIcon glyph="Save" />';
  const [found] = scanAttributes(text);
  assert.equal(found?.tag, "FontIcon");
  assert.equal(found?.attribute, "glyph");
  assert.equal(found?.value, "Save");
  assert.equal(text.slice(found?.valueStart, found?.valueEnd), "Save");
});

test("an expression with an arrow and braces does not end the tag early", () => {
  const found = scanAttributes('<Card onclick={() => { go(">"); }} glyph="View">text</Card>');
  assert.deepEqual(
    found.map(value => `${value.attribute}=${value.value}`),
    ["glyph=View"]
  );
});

test("the contents of script and style are not read as tags", () => {
  const text = '<script lang="ts">const a = "<B glyph=\'x\' />";</script><style>.a { }</style><B glyph="y" />';
  assert.deepEqual(
    scanAttributes(text).map(value => `${value.tag}:${value.value}`),
    ["script:ts", "B:y"]
  );
});

test("an empty value is found, so the completion can offer names in it", () => {
  const [found] = scanAttributes('<FontIcon glyph="" />');
  assert.equal(found?.value, "");
  assert.equal(found?.valueStart, found?.valueEnd);
});

test("Save is U+E74E, by name or by character, and FontIcon takes it in glyph", () => {
  assert.equal(codePointOf("Save"), 0xe74e);
  assert.equal(codePointOf(""), 0xe74e);
  assert.equal(codePointOf("Nope"), undefined);
  assert.equal(labelOf(0xe74e), "U+E74E");
  assert.equal(
    isGlyphAttribute({
      tag: "FontIcon",
      attribute: "glyph"
    }),
    true
  );
  assert.equal(
    isGlyphAttribute({
      tag: "TextBlock",
      attribute: "glyph"
    }),
    false
  );
});

test("a shorthand and a directive are read as the compiler finds them", () => {
  const text = "<Icon {glyph} bind:value={model} class:on={a > 1} />";
  const [shorthand] = scanShorthandAttributes(text);
  assert.equal(text.slice(shorthand?.valueStart, shorthand?.valueEnd), "glyph");
  assert.deepEqual(
    scanExpressionAttributes(text).map(value => `${value.attribute}=${value.value}`),
    ["bind:value=model", "class:on=a > 1"]
  );
});

test("a file with an open quote is still scanned, from its text", () => {
  const [found] = scanTags('<Icon glyph="Sa');
  assert.equal(found?.name, "Icon");
});

test("string bindings are read from the script, not from a string that only looks like one", () => {
  const text =
    '<script lang="ts">const a = "x"; let b = $state(`y`); let { c = "z", d: e = "w" } = $props(); let n = 1;</script><p>const q = "no"</p>';
  assert.deepEqual(
    [...stringBindings(text)],
    [
      ["a", "x"],
      ["b", "y"],
      ["c", "z"],
      ["e", "w"]
    ]
  );
});
