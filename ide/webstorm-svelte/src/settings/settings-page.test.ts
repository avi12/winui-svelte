import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const page = readFileSync(new URL("../../entrypoints/winui.settings.svelte", import.meta.url), "utf8");

test("the settings page holds its changes until Apply and is found by its keywords", () => {
  assert.match(page, /hasApplyButton: true/u);
  assert.match(page, /searchableKeywords: \[[^\]]*"glyph"/u);
  assert.match(page, /useApplyButton\(\{\s*onApply: \(\) => settings\.set\(\{ \.\.\.draft \}\)/u);
});

test("no control of the page writes the store before Apply", () => {
  const children = ["PreviewToggles", "MediaEnvironment"].map(name =>
    readFileSync(new URL(`./ui/${name}.svelte`, import.meta.url), "utf8")
  );
  const writes = [page, ...children].filter(text => /\bsettings\.set\(\{(?! \.\.\.draft)/u.test(text));
  assert.deepEqual(writes, []);
});
