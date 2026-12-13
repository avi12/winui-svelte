import assert from "node:assert/strict";
import { test } from "node:test";

import { offeredCursorShapes } from "winui-svelte-ide/completions/css-ide-data.ts";
import { cursorInlineSvg, cursorMarkdown } from "winui-svelte-ide/previews/css-preview-cursor-svg.ts";

// Every keyword an editor offers after `cursor:`: the CSS keywords, and the prefixed spellings browsers once needed
const OFFERED = [
  "auto", "default", "none", "context-menu", "help", "pointer", "progress", "wait", "cell", "crosshair", "text",
  "vertical-text", "alias", "copy", "move", "no-drop", "not-allowed", "grab", "grabbing", "all-scroll", "col-resize",
  "row-resize", "n-resize", "e-resize", "s-resize", "w-resize", "ne-resize", "nw-resize", "se-resize", "sw-resize",
  "ew-resize", "ns-resize", "nesw-resize", "nwse-resize", "zoom-in", "zoom-out", "-webkit-grab", "-webkit-grabbing",
  "-webkit-zoom-in", "-webkit-zoom-out", "-moz-grab", "-moz-grabbing", "-moz-zoom-in", "-moz-zoom-out"
];

test("every cursor keyword an editor offers has a drawing, those WinUI cannot show included", () => {
  const shapes = new Map(offeredCursorShapes());
  const lacking = OFFERED.filter(keyword => {
    const shape = shapes.get(keyword);
    const isDrawn = shape !== undefined && cursorInlineSvg({
      shape
    }) !== undefined;
    return !isDrawn;
  });
  assert.deepEqual(lacking, []);
});

test("a prefixed cursor keyword draws the same shape as its twin", () => {
  const shapes = new Map(offeredCursorShapes());
  assert.equal(shapes.get("-webkit-grab"), shapes.get("grab"));
  assert.equal(shapes.get("-moz-grabbing"), shapes.get("grabbing"));
});

test("the row icon and the page picture of a keyword come from one drawing", () => {
  const sizes = /(?<=<svg [^>]*?) (?:width|height)="\d+"/gu;
  const lacking = [...offeredCursorShapes()].filter(([keyword, shape]) => {
    const icon = cursorInlineSvg({
       keyword,
       shape 
    })?.replaceAll(sizes, "");
    const page = cursorMarkdown({
       keyword,
       shape 
    })?.match(/base64,([^)]+)\)/u)?.[1];
    const pageSvg = page === undefined ? undefined : Buffer.from(page, "base64").toString().replaceAll(sizes, "");
    return icon === undefined || icon !== pageSvg;
  });
  assert.deepEqual(lacking.map(([keyword]) => keyword), []);
});

test("a keyword whose cursor is not the WinUI shape it maps to draws its own: a closed fist, an open hand, a pointing hand", () => {
  const drawn = ["grab", "grabbing", "pointer"].map(keyword => cursorInlineSvg({
     keyword,
     shape: "Hand" 
  }));
  assert.equal(new Set(drawn).size, drawn.length);
});
