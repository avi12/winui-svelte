import { isInMarkupString } from "./markup-strings.ts";
import assert from "node:assert/strict";
import { test } from "node:test";

const SOURCE = [
  "import { label } from \"./label.ts\";",
  "const APP = `<script lang=\"ts\">",
  "  let node: Element | undefined;",
  "</script>",
  "<TextBlock text=\"${label(missing)}\" />`;",
  "const VIEW = \"<ItemsView key={row => row.id} />\";",
  "const PROSE = `a ${label(\"b\")} c`;",
  ""
].join("\n");

// Where `text` is, counted from 1 as WebStorm counts
function placeOf(text: string) {
  const before = SOURCE.slice(0, SOURCE.indexOf(text)).split("\n");
  return {
    file: "app.test.ts",
    source: SOURCE,
    line: before.length,
    column: (before.at(-1)?.length ?? 0) + 1
  };
}

test("the text of a string that starts with a tag is markup, on any of its lines", () => {
  assert.equal(isInMarkupString(placeOf("Element | undefined")), true);
  assert.equal(isInMarkupString(placeOf("row => row.id")), true);
});

test("an expression in a template, an import and any other string are code", () => {
  assert.equal(isInMarkupString(placeOf("missing")), false);
  assert.equal(isInMarkupString(placeOf("./label.ts")), false);
  assert.equal(isInMarkupString(placeOf("a ${label")), false);
  assert.equal(isInMarkupString(placeOf("const VIEW")), false);
});
