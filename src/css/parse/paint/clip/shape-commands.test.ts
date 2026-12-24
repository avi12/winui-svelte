import { parseClipPath, readClipShape, resolveClipShape } from "#src/css/parse/paint/clip-shapes.js";
import { fittedRadii } from "./corner-curves.ts";
import assert from "node:assert/strict";
import { test } from "node:test";

const SIZE = {
  width: 200,
  height: 100
};

function commandsOf(text: string) {
  const result = parseClipPath(text);
  assert.ok(result.isValid && result.shape !== null, text);
  const resolved = resolveClipShape({
    shape: readClipShape(JSON.stringify(result.shape)),
    ...SIZE
  });
  assert.ok(resolved.kind === "path", text);
  return resolved.commands.map(({ kind, ...numbers }) => [kind, ...Object.values(numbers)]);
}

function reasonOf(text: string) {
  const result = parseClipPath(text);
  assert.ok(!result.isValid, text);
  return result.reason;
}

const rows: [string, string, (string | number | boolean)[][]][] = [
  ["lines to and by, across and down", "shape(from 10px 10px, line to 100% 10px, line by -20px 50%, hline to center, vline by 10px, hline by -10%, vline to bottom, close)", [
    ["move", 10, 10],
    ["line", 200, 10],
    ["line", 180, 60],
    ["line", 100, 60],
    ["line", 100, 70],
    ["line", 80, 70],
    ["line", 80, 100],
    ["close"]
  ]],
  ["a move starts another figure, and close goes back to its start", "shape(from 0 0, line to 10px 0, close, line by 5px 5px, move by 10px 10px, line by 1px 0, close, line by 0 1px)", [
    ["move", 0, 0],
    ["line", 10, 0],
    ["close"],
    ["line", 5, 5],
    ["move", 15, 15],
    ["line", 16, 15],
    ["close"],
    ["line", 15, 16]
  ]],
  ["one control point is quadratic, two are cubic", "shape(from 0 0, curve to 100px 0 with 50% 50%, curve to 200px 0 with 120px 10px / 180px 20px)", [
    ["move", 0, 0],
    ["quadratic", 100, 50, 100, 0],
    ["cubic", 120, 10, 180, 20, 200, 0]
  ]],
  ["control points are from the start with by, or from where they say", "shape(from 10px 10px, curve by 20px 0 with 5px 5px, curve to 90px 10px with 0 5px from start / 0 -5px from end, curve by 10px 0 with 1px 1px from origin)", [
    ["move", 10, 10],
    ["quadratic", 15, 15, 30, 10],
    ["cubic", 30, 15, 90, 5, 90, 10],
    ["quadratic", 1, 1, 100, 10]
  ]],
  ["smooth reflects the control point before it", "shape(from 0 0, curve to 20px 0 with 5px 10px / 15px 10px, smooth to 40px 0 with 35px -10px, curve to 60px 0 with 50px 8px, smooth to 80px 0, smooth by 20px 0)", [
    ["move", 0, 0],
    ["cubic", 5, 10, 15, 10, 20, 0],
    ["cubic", 25, -10, 35, -10, 40, 0],
    ["quadratic", 50, 8, 60, 0],
    ["quadratic", 70, -8, 80, 0],
    ["quadratic", 90, 8, 100, 0]
  ]],
  ["an arc is small and counterclockwise unless it says otherwise", "shape(from 0 50px, arc to 50px 0 of 50px, arc to 100px 50px of 10% 50% cw large rotate 45deg)", [
    ["move", 0, 50],
    ["arc", 50, 50, 0, false, false, 50, 0],
    ["arc", 20, 50, 45, true, true, 100, 50]
  ]],
  ["positions may be sides", "shape(evenodd from top left, line to right top, line to right 10px bottom 10px)", [
    ["move", 0, 0],
    ["line", 200, 0],
    ["line", 190, 90]
  ]]
];

for (const [name, text, expected] of rows) {
  test(`shape(): ${name}`, () => assert.deepEqual(commandsOf(text), expected));
}

test("one radius of an arc in percent is of the box's diagonal", () => {
  const [, arc = []] = commandsOf("shape(from 0 0, arc to 10px 0 of 50%)");
  assert.equal(Math.round(Number(arc[1])), Math.round(Math.sqrt((200 ** 2 + 100 ** 2) / 2) / 2));
});

test("a shape() that is not one names the command at fault", () => {
  assert.match(reasonOf("shape(line to 1px 1px)"), /from and a position/u);
  assert.match(reasonOf("shape(from 0 0)"), /commands separated by commas/u);
  assert.match(reasonOf("shape(from 0 0, line 1px 1px)"), /found "line 1px 1px"/u);
  assert.match(reasonOf("shape(from 0 0, spline to 1px 1px)"), /found "spline to 1px 1px"/u);
  assert.match(reasonOf("shape(from 0 0, arc to 1px 1px)"), /found "arc/u);
  assert.match(reasonOf("shape(from 0 0, arc to 1px 1px of 2px sideways)"), /sideways/u);
  assert.match(reasonOf("shape(from 0 0, smooth to 1px 1px with 0 0 / 1px 1px)"), /found "smooth/u);
  assert.match(reasonOf("shape(from 0 0, close 1px)"), /found "close 1px"/u);
  assert.match(reasonOf("url(#a)"), /no element for/u);
});

function cornersOf(curvatures: number[]) {
  const resolved = resolveClipShape({
    shape: {
      kind: "corners",
      radii: [20, 20, 20, 20],
      curvatures,
      border: null
    },
    ...SIZE
  });
  return resolved.kind === "path" ? resolved.commands : [];
}

test("corner-shape draws a bevel, a notch, a scoop and a square corner", () => {
  const drawn = cornersOf([0, -8, -1, 8]).map(({ kind, ...numbers }) => [kind, ...Object.values(numbers)]);
  assert.deepEqual(drawn, [
    ["move", 0, 20],
    ["line", 0, 20],
    ["line", 20, 0],
    ["line", 180, 0],
    ["line", 180, 20],
    ["line", 200, 20],
    ["line", 200, 80],
    ["arc", 20, 20, 0, false, false, 180, 100],
    ["line", 20, 100],
    ["line", 0, 100],
    ["line", 0, 80],
    ["close"]
  ]);
});

test("a squircle passes between the circle and the corner, and ends where the side starts", () => {
  const [, , ...corner] = cornersOf([2, 1, 1, 1]);
  const middle = corner[7];
  const last = corner[15];
  const distance = middle?.kind === "line" ? Math.round(middle.x * 100) / 100 : 0;
  // On the diagonal of a corner of 20px: a circle is 5.86px in, a squircle 20 - 20 / 2 ** (1 / 4)
  assert.equal(distance, 3.18);
  assert.deepEqual(last, {
    kind: "line",
    x: 20,
    y: 0
  });
});

test("radii that fit are kept, and a side's too large sum shrinks them all", () => {
  const radii = [10, 30, 10, 10].map(radius => ({
    x: radius,
    y: radius
  }));
  assert.deepEqual(
    fittedRadii({
    radii,
    width: 100,
    height: 100
  }), radii
  );
  assert.equal(
    fittedRadii({
    radii,
    width: 100,
    height: 20
  })[1]?.x, 15
  );
});
