import { lower } from "#src/css/translate/properties/test-support/fixtures.js";
import assert from "node:assert/strict";
import { test } from "node:test";

function clipOf(declarations: string) {
  const result = lower({
    elementType: "border",
    declarations
  });
  assert.deepEqual(result.errors, [], declarations);
  const written = result.writes.find(([target]) => target === "clip-shape")?.[1];
  return {
    setters: result.setters,
    warnings: result.warnings,
    shape: written === undefined ? null : JSON.parse(written)
  };
}

function errorOf(declarations: string) {
  return lower({
    elementType: "border",
    declarations
  }).errors.join("\n");
}

test("clip is the clip-path rect() it was before", () => {
  const { shape } = clipOf("clip: rect(1px, 20px, 30px, auto)");
  assert.equal(shape.kind, "inset");
  assert.deepEqual([shape.top.pixels, shape.right, shape.left.pixels], [1, {
    percent: 100,
    pixels: -20
  }, 0]);
  assert.equal(clipOf("clip: auto").shape, null);
  assert.match(errorOf("clip: circle(4px)"), /auto or rect/u);
});

test("round and square corners are a CornerRadius, with no clip", () => {
  assert.deepEqual(clipOf("border-radius: 8px; corner-shape: round"), {
    setters: [["CornerRadius", "8,8,8,8"]],
    warnings: [],
    shape: null
  });
  assert.deepEqual(clipOf("border-radius: 8px 6px; corner-shape: square round"), {
    setters: [["CornerRadius", "0,6,0,6"]],
    warnings: [],
    shape: null
  });
});

test("another curve is a clip over square corners, with the radii and the border's color", () => {
  assert.deepEqual(clipOf("border-radius: 8px 6px 4px 2px; border: 1px solid red; corner-shape: squircle bevel notch superellipse(-1)"), {
    setters: [["BorderThickness", "1,1,1,1"], ["BorderBrush", "#FF0000"], ["CornerRadius", "0,0,0,0"]],
    warnings: [],
    shape: {
      kind: "corners",
      radii: [8, 6, 4, 2],
      curvatures: [2, 0, -8, -1],
      border: "#FF0000"
    }
  });
});

const spellings: [string, number[], number[]][] = [
  ["corner: 10px squircle", [10, 10, 10, 10], [2, 2, 2, 2]],
  ["corner: bevel 4px 8px", [4, 8, 4, 8], [0, 0, 0, 0]],
  ["corner-top: 10px 4px scoop", [10, 4, 0, 0], [-1, -1, 1, 1]],
  ["corner-bottom: 10px 4px scoop bevel", [0, 0, 4, 10], [1, 1, 0, -1]],
  ["corner-inline-end: 6px notch", [0, 6, 6, 0], [1, -8, -8, 1]],
  ["corner-block-start: 6px notch", [6, 6, 0, 0], [-8, -8, 1, 1]],
  ["corner-end-start: 6px bevel", [0, 0, 0, 6], [1, 1, 1, 0]],
  ["border-radius: 5px; corner-left-shape: bevel scoop", [5, 5, 5, 5], [0, 1, 1, -1]],
  ["border-radius: 5px; corner-top-right-shape: superellipse(infinity); corner-start-start-shape: superellipse(1.5)", [5, 5, 5, 5], [1.5, 8, 1, 1]]
];

for (const [declarations, radii, curvatures] of spellings) {
  test(`${declarations} is one curve and one radius for each corner`, () => {
    const { shape } = clipOf(declarations);
    assert.deepEqual([shape.radii, shape.curvatures], [radii, curvatures]);
  });
}

test("a corner shape that is not one, or a radius that is not known, is an error", () => {
  assert.match(errorOf("corner-shape: wavy"), /expected round, squircle, square, bevel, scoop, notch or superellipse/u);
  assert.match(errorOf("corner-top-left-shape: round bevel"), /one value for the corner/u);
  assert.match(errorOf("border-radius: var(--control-corner-radius); corner-shape: bevel"), /write the radii in px/u);
});

test("an element has one clip: clip-path replaces the corners and says so", () => {
  const { shape, warnings } = clipOf("clip-path: circle(50%); border-radius: 4px; corner-shape: bevel");
  assert.equal(shape.kind, "circle");
  assert.match(warnings.join(), /its corner-shape is not drawn/u);
});

test("the words SVG has for pointer-events are the ones WinUI hits by", () => {
  assert.deepEqual(clipOf("pointer-events: visiblePainted").setters, [["IsHitTestVisible", "True"]]);
  assert.match(errorOf("pointer-events: sideways"), /pointer-events/u);
});

test("stroke-color and stroke: none are the Stroke brush", () => {
  const strokes = ["stroke-color: red", "stroke: none"].map(declarations => lower({
    elementType: "path",
    declarations
  }).setters);
  assert.deepEqual(strokes, [[["Stroke", "#FF0000"]], [["Stroke", "#00FFFFFF"]]]);
});

test("mask is all of its longhands by the time a window reads it", () => {
  const { writes } = lower({
    elementType: "border",
    declarations: "mask-size: 4px; mask: url(a.png) center / cover no-repeat, linear-gradient(black, transparent)"
  });
  const [layer, below] = JSON.parse(writes[0]?.[1] ?? "{}").mask;
  assert.equal(layer.size, "cover");
  assert.equal(below.size, undefined, "a longhand before the shorthand is back to its first value");
});
