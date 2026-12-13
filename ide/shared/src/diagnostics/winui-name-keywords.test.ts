import assert from "node:assert/strict";
import { test } from "node:test";

import { winuiNameIssues } from "winui-svelte-ide/diagnostics/winui-name-keywords.ts";

function fixed(text: string) {
  return winuiNameIssues(text).flatMap(({ start, end, keywords }) =>
    keywords.map(keyword => `${text.slice(0, start)}${keyword}${text.slice(end)}`)
  ).toSorted();
}

test("a WinUI name written as a CSS value is flagged, with every keyword that can be written instead", () => {
  assert.deepEqual(fixed("<style>\n.a { cursor: SizeAll; }\n</style>"), [
    "<style>\n.a { cursor: all-scroll; }\n</style>",
    "<style>\n.a { cursor: move; }\n</style>"
  ]);
  assert.deepEqual(fixed("<style>\n.a { text-align: Center }\n</style>"), ["<style>\n.a { text-align: center }\n</style>"]);
  assert.deepEqual(fixed("<style>\n.a { cursor: Pin; }\n</style>"), ["<style>\n.a { cursor: -winui-pin; }\n</style>"]);
});

test("a keyword CSS knows, in any property, is not flagged", () => {
  assert.deepEqual(winuiNameIssues("<style>\n.a { cursor: move; text-align: center; color: red }\n</style>"), []);
  assert.deepEqual(winuiNameIssues("<style>\n.a { cursor: -winui-pin }\n</style>"), []);
});
