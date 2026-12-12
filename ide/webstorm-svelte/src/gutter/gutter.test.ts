import assert from "node:assert/strict";
import { after, test } from "node:test";

import { colorGutter } from "#src/gutter/color-gutter.ts";
import { resourceMarkers } from "#src/gutter/resource-markers.ts";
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

test("a line that uses a WinUI brush gets its light and dark swatch in the gutter, with the chain in the tooltip", () => {
  const text = ".a { color: var(--accent-button-background); }";
  const [marker] = resourceMarkers({
    text,
    isEnabled: true
  });
  assert.equal(marker?.offset, text.indexOf("var("));
  assert.match(marker !== undefined && "svg" in marker.icon ? marker.icon.svg : "", /fill="#76b9ed"/u);
  assert.match(marker?.tooltip ?? "", /AccentButtonBackground → AccentFillColorDefaultBrush/u);
  assert.match(marker?.popup ?? "", /<a [^>]*href="https:\/\/learn\.microsoft\.com\/[^"]*xaml-theme-resources"/u);
});

test("several resources on a line show the first and say how many more", () => {
  const text = ".a { color: var(--accent-button-background); background: var(--text-fill-color-primary); }\n.b { color: var(--text-fill-color-primary); }";
  const markers = resourceMarkers({
    text,
    isEnabled: true
  });
  assert.equal(markers.length, 2);
  assert.match(markers[0]?.tooltip ?? "", /\+1 more on this line/u);
  assert.doesNotMatch(markers[1]?.tooltip ?? "", /more on this line/u);
});

test("a resource in a component's style block, alone or in a shorthand, gets a swatch on its line", () => {
  const text = "<div></div>\n<style>\n  .a { color: var(--text-fill-color-primary); }\n  .b { border: 1px solid var(--accent-button-background, red); }\n  .c { color: #ff0000; }\n</style>";
  const lines = resourceMarkers({
    text,
    isEnabled: true
  }).map(({ offset }) => text.slice(0, offset).split("\n").length);
  assert.deepEqual(lines, [3, 4]);
});

test("no gutter swatch with the resource hints off", () => {
  assert.deepEqual(
    resourceMarkers({
      text: ".a { color: var(--accent-button-background); }",
      isEnabled: false
    }),
    []
  );
});
