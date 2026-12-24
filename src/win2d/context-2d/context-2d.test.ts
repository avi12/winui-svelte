import { parseFont } from "./content/font.ts";
import { createCanvas2D } from "./element/canvas-element.ts";
import { Path2D } from "./geometry/path.ts";
import { colorFromCss } from "./paint/css-color.ts";
import { roInitialize } from "@microsoft/dynwinrt";
import { assertColor } from "#src/win2d/test-support/assert-color.js";
import { BLUE, canvasOf, CLEAR, colorAt, GREEN, IS_AVAILABLE, MIDDLE, RED, SIZE } from "#src/win2d/context-2d/context-2d/test-support/fixtures.js";
import { initWindowsAppSdk } from "#src/window/bootstrap/bootstrap.js";
import assert from "node:assert/strict";
import { test } from "node:test";

if (IS_AVAILABLE) {
  roInitialize();
  initWindowsAppSdk();
}

test("CSS colors and font shorthands are read in house", () => {
  assert.deepEqual(colorFromCss("red"), RED);
  assert.deepEqual(colorFromCss("#00f"), BLUE);
  assert.deepEqual(colorFromCss("rgb(0, 128, 0)"), GREEN);
  assert.deepEqual(colorFromCss("rgba(0, 0, 0, 0)"), CLEAR);
  assert.equal(colorFromCss("not a color"), undefined);
  assert.deepEqual(parseFont("italic bold 12pt \"Segoe UI\", sans-serif"), {
    slant: "italic",
    weight: 700,
    size: 16,
    family: "Segoe UI"
  });
  assert.deepEqual(parseFont("600 20px/1.5 monospace"), {
    slant: "normal",
    weight: 600,
    size: 20,
    family: "Consolas"
  });
  assert.equal(parseFont("bold sans-serif"), undefined);
  assert.equal(parseFont("12px"), undefined);
});

test("a Path2D reads an SVG path and follows the same calls as a context", () => {
  const square = new Path2D("M 2 2 h 4 v 4 h -4 z");
  assert.deepEqual(square.segments.map(segment => segment.kind), ["move", "line", "line", "line", "close"]);
  const rounded = new Path2D();
  rounded.roundRect(0, 0, 10, 10, 3);
  assert.ok(rounded.segments.length > 8);
  const copy = new Path2D(square);
  assert.equal(copy.segments.length, square.segments.length);
  assert.throws(() => rounded.arc(0, 0, -1, 0, 1), RangeError);
});

test("a canvas has the members a library reads", { skip: !IS_AVAILABLE }, () => {
  const canvas = createCanvas2D();
  assert.equal(canvas.width, 300);
  assert.equal(canvas.height, 150);
  assert.equal(canvas.getContext("webgl"), null);
  assert.equal(canvas.getContext("2d"), canvas.getContext("2d"));
  canvas.style.setProperty("box-sizing", "border-box");
  assert.equal(canvas.style.boxSizing, "border-box");
  assert.deepEqual(canvas.getBoundingClientRect(), {
    x: 0,
    y: 0,
    left: 0,
    top: 0,
    right: 300,
    bottom: 150,
    width: 300,
    height: 150
  });
  const seen: string[] = [];
  canvas.addEventListener("pointerdown", event => seen.push(`${event.type}:${String(event["clientX"])}`));
  canvas.dispatchEvent({
    type: "pointerdown",
    clientX: 7
  });
  assert.deepEqual(seen, ["pointerdown:7"]);
});

test("fillRect fills with the fill style, and setting the size clears and resets", { skip: !IS_AVAILABLE }, () => {
  const { canvas, context } = canvasOf();
  context.fillStyle = "red";
  context.fillRect(0, 0, MIDDLE, SIZE);
  context.fillStyle = "#0000ff";
  context.fillRect(MIDDLE, 0, MIDDLE, SIZE);
  assert.equal(context.fillStyle, "#0000ff");
  assertColor({
    actual: colorAt({
      canvas,
      x: 4,
      y: 4
    }),
    expected: RED
  });
  assertColor({
    actual: colorAt({
      canvas,
      x: SIZE - 4,
      y: 4
    }),
    expected: BLUE
  });
  canvas.width = SIZE;
  assert.equal(context.fillStyle, "#000000");
  assertColor({
    actual: colorAt({
      canvas,
      x: 4,
      y: 4
    }),
    expected: CLEAR
  });
});

test("stroke draws a line of the line width in the stroke style", { skip: !IS_AVAILABLE }, () => {
  const { canvas, context } = canvasOf();
  context.strokeStyle = "rgb(0, 128, 0)";
  context.lineWidth = 4;
  context.beginPath();
  context.moveTo(0, MIDDLE);
  context.lineTo(SIZE, MIDDLE);
  context.stroke();
  assertColor({
    actual: colorAt({
      canvas,
      x: MIDDLE,
      y: MIDDLE
    }),
    expected: GREEN
  });
  assertColor({
    actual: colorAt({
      canvas,
      x: MIDDLE,
      y: MIDDLE - 3
    }),
    expected: CLEAR
  });
  context.lineWidth = -1;
  assert.equal(context.lineWidth, 4);
});

test("fill takes the nonzero or the even-odd rule", { skip: !IS_AVAILABLE }, () => {
  const nonzero = canvasOf();
  const evenodd = canvasOf();
  for (const { context, rule } of [
    {
      context: nonzero.context,
      rule: "nonzero"
    },
    {
      context: evenodd.context,
      rule: "evenodd"
    }
  ] as const) {
    context.fillStyle = "red";
    context.beginPath();
    context.rect(2, 2, 28, 28);
    context.rect(10, 10, 12, 12);
    context.fill(rule);
  }

  assertColor({
    actual: colorAt({
      canvas: nonzero.canvas,
      x: MIDDLE,
      y: MIDDLE
    }),
    expected: RED
  });
  assertColor({
    actual: colorAt({
      canvas: evenodd.canvas,
      x: MIDDLE,
      y: MIDDLE
    }),
    expected: CLEAR
  });
  assertColor({
    actual: colorAt({
      canvas: evenodd.canvas,
      x: 5,
      y: 5
    }),
    expected: RED
  });
});

test("arc and ellipse draw round shapes, and isPointInPath hit-tests the path", { skip: !IS_AVAILABLE }, () => {
  const { canvas, context } = canvasOf();
  context.fillStyle = "red";
  context.beginPath();
  context.arc(MIDDLE, MIDDLE, 10, 0, Math.PI * 2);
  context.fill();
  assert.equal(context.isPointInPath(MIDDLE, MIDDLE), true);
  assert.equal(context.isPointInPath(1, 1), false);
  assertColor({
    actual: colorAt({
      canvas,
      x: MIDDLE,
      y: MIDDLE
    }),
    expected: RED
  });
  assertColor({
    actual: colorAt({
      canvas,
      x: MIDDLE + 8,
      y: MIDDLE
    }),
    expected: RED
  });
  assertColor({
    actual: colorAt({
      canvas,
      x: MIDDLE + 9,
      y: MIDDLE + 9
    }),
    expected: CLEAR
  });
  context.beginPath();
  context.ellipse(MIDDLE, MIDDLE, 4, 14, 0, 0, Math.PI * 2);
  context.strokeStyle = "blue";
  context.lineWidth = 2;
  context.stroke();
  assertColor({
    actual: colorAt({
      canvas,
      x: MIDDLE,
      y: MIDDLE - 14
    }),
    expected: BLUE
  });
});

test("arcTo and roundRect make rounded corners", { skip: !IS_AVAILABLE }, () => {
  const { canvas, context } = canvasOf();
  context.fillStyle = "red";
  context.beginPath();
  context.roundRect(2, 2, 28, 28, 10);
  context.fill();
  assertColor({
    actual: colorAt({
      canvas,
      x: MIDDLE,
      y: MIDDLE
    }),
    expected: RED
  });
  assertColor({
    actual: colorAt({
      canvas,
      x: 3,
      y: 3
    }),
    expected: CLEAR
  });
  const arcs = canvasOf();
  arcs.context.fillStyle = "blue";
  arcs.context.beginPath();
  arcs.context.moveTo(4, 4);
  arcs.context.arcTo(28, 4, 28, 28, 8);
  arcs.context.lineTo(28, 28);
  arcs.context.lineTo(4, 28);
  arcs.context.closePath();
  arcs.context.fill();
  assertColor({
    actual: colorAt({
      canvas: arcs.canvas,
      x: MIDDLE,
      y: MIDDLE
    }),
    expected: BLUE
  });
  assertColor({
    actual: colorAt({
      canvas: arcs.canvas,
      x: 27,
      y: 5
    }),
    expected: CLEAR
  });
});

test("linear and radial gradients blend their stops", { skip: !IS_AVAILABLE }, () => {
  const { canvas, context } = canvasOf();
  const linear = context.createLinearGradient(0, 0, SIZE, 0);
  linear.addColorStop(0, "red");
  linear.addColorStop(1, "blue");
  context.fillStyle = linear;
  context.fillRect(0, 0, SIZE, MIDDLE);
  const near = colorAt({
    canvas,
    x: 1,
    y: 4
  });
  const far = colorAt({
    canvas,
    x: SIZE - 2,
    y: 4
  });
  assert.ok(near.r > 200 && near.b < 60, JSON.stringify(near));
  assert.ok(far.b > 200 && far.r < 60, JSON.stringify(far));
  const radial = context.createRadialGradient(MIDDLE, 24, 0, MIDDLE, 24, 8);
  radial.addColorStop(0, "green");
  radial.addColorStop(1, "green");
  context.fillStyle = radial;
  context.fillRect(0, MIDDLE, SIZE, MIDDLE);
  assertColor({
    actual: colorAt({
      canvas,
      x: MIDDLE,
      y: 24
    }),
    expected: GREEN
  });
  assert.throws(() => linear.addColorStop(2, "red"), RangeError);
  assert.throws(() => linear.addColorStop(0.5, "nope"), SyntaxError);
});

test("save and restore bring back styles, transform and clip", { skip: !IS_AVAILABLE }, () => {
  const { canvas, context } = canvasOf();
  context.fillStyle = "red";
  context.save();
  context.fillStyle = "blue";
  context.translate(16, 16);
  context.rect(0, 0, 4, 4);
  context.clip();
  assert.equal(context.fillStyle, "#0000ff");
  context.restore();
  assert.equal(context.fillStyle, "#ff0000");
  assert.equal(context.getTransform().isIdentity, true);
  context.fillRect(0, 0, SIZE, SIZE);
  assertColor({
    actual: colorAt({
      canvas,
      x: 1,
      y: 1
    }),
    expected: RED
  });
  assertColor({
    actual: colorAt({
      canvas,
      x: SIZE - 1,
      y: SIZE - 1
    }),
    expected: RED
  });
  context.restore();
  assert.equal(context.fillStyle, "#ff0000");
});
