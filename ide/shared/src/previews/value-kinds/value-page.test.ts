import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";

import { valuePageAt } from "./value-page.ts";

const CASES = [
  ["TextBlock", "textAlignment", "Center"],
  ["TextBlock", "fontWeight", "Bold"],
  ["TextBlock", "fontStyle", "Italic"],
  ["Image", "stretch", "UniformToFill"],
  ["Path", "strokeStartLineCap", "Round"],
  ["Path", "strokeLineJoin", "Bevel"]
];

test("an alignment, stretch, pen and weight value gets its picture and page for either editor", () => {
  for (const [tag, attribute, value] of CASES) {
    const text = `<${tag} ${attribute}="${value}" />`;
    const page = valuePageAt({
      text,
      offset: text.indexOf(value) + 1,
      foreground: "#333333"
    });
    assert.ok(page?.svg.startsWith("<svg"), `${tag}.${attribute} is drawn`);
    assert.match(page.markdown, /data:image\/svg\+xml/u);
    assert.equal(text.slice(page.start, page.end), value);
  }
});

test("both editors' value hovers call the shared value page", () => {
  const ide = path.resolve(import.meta.dirname, "../../../..");
  for (const file of ["webstorm-svelte/src/hover/value-hover.ts", "vscode/utils/previews/attribute-previews.ts"]) {
    assert.ok(readFileSync(path.join(ide, file), "utf8").includes("valuePageAt("), file);
  }
});
