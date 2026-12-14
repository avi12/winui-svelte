import assert from "node:assert/strict";
import { after, test } from "node:test";

import { colorGutter } from "#src/gutter/color-gutter.ts";
import { createProjects, writeProjectFile } from "#src/testing/projects.ts";

const projects = await createProjects();
after(() => projects.remove());
const DEPENDENT = await writeProjectFile({
  project: projects.dependent,
  name: "A.svelte",
  content: ""
});

test("a color prop gets a gutter square for the picker, as the hex the picker reads", async () => {
  const markup = '<Border background="#0af" />';
  assert.deepEqual(
    await colorGutter({
      text: markup,
      path: DEPENDENT
    }),
    [
      {
        start: markup.indexOf("#0af"),
        end: markup.indexOf("#0af") + "#0af".length,
        color: "#00aaff"
      }
    ]
  );
});

test("one square a line, and none in a style block, which WebStorm squares itself", async () => {
  const markup = '<Border background="red" borderBrush="blue" />\n<style>\n.a { color: green; }\n</style>';
  const squares = await colorGutter({
    text: markup,
    path: DEPENDENT
  });
  assert.deepEqual(
    squares.map(square => square.color),
    ["#ff0000"]
  );
});
