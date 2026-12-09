import { createInk, INK_MIME_TYPE, type InkContext, type InkPointer, InkTool } from "#src/input/ink/ink.js";
import { PenEraser } from "#src/input/pointer/pen-eraser.js";
import assert from "node:assert/strict";
import test from "node:test";

function recorder() {
  const segments: number[][] = [];
  let from: number[] = [];
  const context: InkContext = {
    strokeStyle: "",
    lineWidth: 0,
    lineCap: "butt",
    globalCompositeOperation: "source-over",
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

function pointer({ x, pressure = 0.5, pointerType = "pen", buttons = 1 }: {
  x: number;
  buttons?: number;
  pressure?: number;
  pointerType?: InkPointer["pointerType"];
}) {
  return {
    offsetX: x,
    offsetY: 0,
    pointerId: 1,
    pointerType,
    pressure,
    buttons,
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

test("the eraser end and the eraser tool erase, wider than the pen", () => {
  const { context, segments } = recorder();
  const ink = createInk({
    width: 2,
    eraserWidth: 10
  });
  ink.down({
    event: pointer({
      x: 0,
      buttons: PenEraser.BUTTONS
    }),
    context
  });
  ink.setTool(InkTool.ERASER);
  ink.down({
    event: pointer({ x: 1 }),
    context
  });
  assert.deepEqual(ink.strokes.map(stroke => stroke.tool), [InkTool.ERASER, InkTool.ERASER]);
  assert.deepEqual(segments.map(segment => segment.at(-1)), [10, 10]);
  assert.equal(context.globalCompositeOperation, "source-over");
});

test("a saved blob loads back, and another file changes nothing", async () => {
  const { context } = recorder();
  const ink = createInk();
  ink.down({
    event: pointer({ x: 3 }),
    context
  });
  const saved = ink.toBlob();
  assert.equal(saved.type, INK_MIME_TYPE);
  const other = createInk();
  await other.load(saved);
  assert.deepEqual(other.strokes, ink.strokes);
  await assert.rejects(other.load(new Blob(["{}"])));
  assert.equal(other.strokes.length, 1);
});
