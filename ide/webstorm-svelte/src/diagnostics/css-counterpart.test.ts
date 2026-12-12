import assert from "node:assert/strict";
import { test } from "node:test";

import { Destination } from "winui-svelte-ide/convert/attribute-rewriter.ts";
import { applyEdits } from "winui-svelte-ide/editing/text-edit.ts";
import type { TextEdit } from "winui-svelte-ide/editing/text-edit.ts";

import {
  CONVERT_ALL_TITLE,
  CSS_COUNTERPART_MESSAGE,
  cssCounterpartDiagnostics
} from "#src/diagnostics/css-counterpart.ts";

const COLLAPSED = '<TextBlock visibility="Collapsed" />';

function diagnose({
  text,
  destination = Destination.STYLE_BLOCK
}: {
  text: string;
  destination?: Destination;
}) {
  return cssCounterpartDiagnostics({
    text,
    destination
  });
}

function fixed({ text, fix }: { text: string; fix: { edits: TextEdit[] } | undefined }) {
  assert.ok(fix, "a fix is offered");
  return applyEdits({
    text,
    edits: fix.edits
  });
}

test("a prop with a CSS counterpart is flagged on the attribute, with the inspection message", async () => {
  const [found, ...others] = await diagnose({ text: COLLAPSED });
  assert.equal(others.length, 0);
  assert.equal(found?.message, CSS_COUNTERPART_MESSAGE);
  assert.equal(COLLAPSED.slice(found?.start, found?.end), 'visibility="Collapsed"');
});

test("the fix moves the prop to a new rule when there is no class and no style block", async () => {
  const [found] = await diagnose({ text: COLLAPSED });
  assert.equal(
    fixed({
      text: COLLAPSED,
      fix: found?.fixes[0]
    }),
    '<TextBlock class="text-block" />\n\n<style>\n  .text-block {\n    display: none;\n  }\n</style>\n'
  );
});

test("the fix is named after the declaration it writes", async () => {
  const [found] = await diagnose({ text: COLLAPSED });
  assert.equal(found?.fixes[0]?.title, "Move to <style> as display: none");
});

test("the fix is named after the destination chosen in the settings", async () => {
  const [found] = await diagnose({
    text: COLLAPSED,
    destination: Destination.STYLE_DIRECTIVE
  });
  assert.equal(found?.fixes[0]?.title, "Convert to style:display");
  assert.equal(
    fixed({
      text: COLLAPSED,
      fix: found?.fixes[0]
    }),
    '<TextBlock style:display="none" />'
  );
});

test("an attribute only the other destination takes is flagged without a fix of its own", async () => {
  const text = '<TextBlock style:display="none" visibility="Collapsed" />';
  const block = await diagnose({
    text,
    destination: Destination.STYLE_BLOCK
  });
  const directive = await diagnose({
    text,
    destination: Destination.STYLE_DIRECTIVE
  });
  assert.equal(block.length, 1);
  assert.equal(directive.length, 1);
  assert.equal(
    directive[0]?.fixes.some(fix => fix.title.startsWith("Convert to")),
    false
  );
});

test("the intention is the last fix of every problem: all of the file at once", async () => {
  const text = '<TextBlock visibility="Collapsed" />\n<TextBlock visibility="Visible" opacity="0.5" />';
  const found = await diagnose({ text });
  const all = found.map(diagnostic => diagnostic.fixes.at(-1));
  assert.equal(found.length >= 2, true);
  assert.equal(
    all.every(fix => fix?.title === CONVERT_ALL_TITLE),
    true
  );
  const converted = fixed({
    text,
    fix: all[0]
  });
  assert.equal(converted.includes("visibility="), false);
  assert.equal(converted.includes("<style>"), true);
});

test("a second run changes nothing: a converted file has nothing flagged", async () => {
  const [found] = await diagnose({ text: COLLAPSED });
  const once = fixed({
    text: COLLAPSED,
    fix: found?.fixes.at(-1)
  });
  assert.deepEqual(await diagnose({ text: once }), []);
});

test("an html element, a prop without a counterpart and an unreadable expression are left alone", async () => {
  assert.deepEqual(await diagnose({ text: '<div visibility="Collapsed"></div>' }), []);
  assert.deepEqual(await diagnose({ text: '<TextBlock text="Hello" />' }), []);
  assert.deepEqual(await diagnose({ text: "<TextBlock visibility={pick(a, b)} />" }), []);
});

test("a word of another enum is not converted", async () => {
  assert.deepEqual(await diagnose({ text: '<TextBlock visibility="Sideways" />' }), []);
});

test("a condition of two enum members moves to a class directive and a rule", async () => {
  const text = "<TextBlock visibility={on ? Visibility.Visible : Visibility.Collapsed} />";
  const [found] = await diagnose({ text });
  const result = fixed({
    text,
    fix: found?.fixes[0]
  });
  assert.equal(result.includes("class:"), true);
  assert.equal(result.includes("display: none"), true);
});
