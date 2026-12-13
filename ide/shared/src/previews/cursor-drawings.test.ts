import assert from "node:assert/strict";
import { test } from "node:test";

import { cursorShapes } from "winui-svelte-ide/completions/css-ide-data.ts";
import { cursorInlineSvg } from "winui-svelte-ide/previews/css-preview-cursor-svg.ts";

// Every keyword an editor offers after `cursor:`: the CSS keywords, and the prefixed spellings browsers once needed
const OFFERED = [
  "auto", "default", "none", "context-menu", "help", "pointer", "progress", "wait", "cell", "crosshair", "text",
  "vertical-text", "alias", "copy", "move", "no-drop", "not-allowed", "grab", "grabbing", "all-scroll", "col-resize",
  "row-resize", "n-resize", "e-resize", "s-resize", "w-resize", "ne-resize", "nw-resize", "se-resize", "sw-resize",
  "ew-resize", "ns-resize", "nesw-resize", "nwse-resize", "zoom-in", "zoom-out", "-webkit-grab", "-webkit-grabbing",
  "-webkit-zoom-in", "-webkit-zoom-out", "-moz-grab", "-moz-grabbing", "-moz-zoom-in", "-moz-zoom-out"
];

// The keywords WinUI has no shape for, so nothing is drawn: the stylesheet check reports them as errors instead
const UNDRAWN = new Map([
  ["none", "WinUI cannot hide the pointer over one element"],
  ["zoom-in", "no InputSystemCursorShape is a magnifier"],
  ["zoom-out", "no InputSystemCursorShape is a magnifier"],
  ["-webkit-zoom-in", "the prefixed zoom-in"],
  ["-webkit-zoom-out", "the prefixed zoom-out"],
  ["-moz-zoom-in", "the prefixed zoom-in"],
  ["-moz-zoom-out", "the prefixed zoom-out"]
]);

test("every cursor keyword an editor offers has a drawing, or a stated reason for none", () => {
  const shapes = new Map(cursorShapes());
  const lacking = OFFERED.filter(keyword => {
    const shape = shapes.get(keyword);
    const isDrawn = shape !== undefined && cursorInlineSvg({
      shape
    }) !== undefined;
    return isDrawn === UNDRAWN.has(keyword);
  });
  assert.deepEqual(lacking, []);
});

test("a prefixed cursor keyword draws the same shape as its twin", () => {
  const shapes = new Map(cursorShapes());
  assert.equal(shapes.get("-webkit-grab"), shapes.get("grab"));
  assert.equal(shapes.get("-moz-grabbing"), shapes.get("grabbing"));
});
