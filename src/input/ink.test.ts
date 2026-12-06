import { createInk, type InkContext, type InkPointer } from "#src/input/ink.js";
import assert from "node:assert/strict";
import test from "node:test";

function recorder() {
  const segments: number[][] = [];
  let from: number[] = [];
  const context: InkContext = {
    strokeStyle: "",
    lineWidth: 0,
    lineCap: "butt",
    beginPath() {
      from = [];
    },
    moveTo(x, y) {
      from = [x, y];
    },
    lineTo(x, y) {
      segments.push([...from, x, y, context.lineWidth]);
    },
    stroke() {}
  };
  return {
    context,
    segments
  };
}

function pointer({ x, pressure = 0.5, pointerType = "pen" }: {
  x: number;
  pressure?: number;
  pointerType?: InkPointer["pointerType"];
}) {
  return {
    offsetX: x,
    offsetY: 0,
    pointerId: 1,
    pointerType,
    pressure,
    getCoalescedEvents: () => []
  } satisfies InkPointer;
}

test("a dot, then only the new segments, as wide as the pressure", () => {
  const { context, segments } = recorder();
  const ink = createInk({ width: 2 });
  ink.down({
    event: pointer({ x: 0 }),
    context
  });
  ink.move({
    event: pointer({
      x: 5,
      pressure: 1
    }),
    context
  });
  ink.up({ pointerId: 1 });
  ink.move({
    event: pointer({ x: 9 }),
    context
  });
  assert.deepEqual(segments, [[0, 0, 0, 0, 2], [0, 0, 5, 0, 4]]);
});

test("pen only ignores a mouse, and undo removes the newest stroke", () => {
  const { context, segments } = recorder();
  const ink = createInk({ isPenOnly: true });
  ink.down({
    event: pointer({
      x: 0,
      pointerType: "mouse"
    }),
    context
  });
  assert.equal(ink.strokes.length, 0);
  ink.down({
    event: pointer({ x: 1 }),
    context
  });
  ink.undo();
  segments.length = 0;
  ink.redraw(context);
  assert.deepEqual(segments, []);
});
