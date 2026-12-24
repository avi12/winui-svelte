import { roInitialize } from "@microsoft/dynwinrt";
import { pixelAt, readPixels } from "#src/win2d/canvas/resources.js";
import { assertColor } from "#src/win2d/test-support/assert-color.js";
import { BLUE, canvasOf, CLEAR, colorAt, GREEN, IS_AVAILABLE, MIDDLE, RED, SIZE } from "#src/win2d/context-2d/context-2d/test-support/fixtures.js";
import { createCanvas2D } from "#src/win2d/context-2d/element/canvas-element.js";
import { Path2D } from "#src/win2d/context-2d/geometry/path.js";
import { initWindowsAppSdk } from "#src/window/bootstrap/bootstrap.js";
import assert from "node:assert/strict";
import { test } from "node:test";

if (IS_AVAILABLE) {
  roInitialize();
  initWindowsAppSdk();
}

test("fillText puts ink where the baseline and alignment say, and measureText measures it", { skip: !IS_AVAILABLE }, () => {
  const { canvas, context } = canvasOf(64);
  context.font = "bold 24px sans-serif";
  const metrics = context.measureText("WW");
  const single = context.measureText("W");
  assert.ok(metrics.width > single.width * 1.5, `${metrics.width} vs ${single.width}`);
  assert.ok(metrics.actualBoundingBoxAscent > 0 && metrics.fontBoundingBoxAscent >= metrics.actualBoundingBoxAscent);
  context.fillStyle = "red";
  context.textBaseline = "top";
  context.fillText("W", 4, 4);
  const pixels = readPixels(canvas.target);
  function hasInk({ from, to }: {
    from: number;
    to: number;
  }) {
    for (let y = from; y < to; y++) {
      for (let x = 0; x < 64; x++) {
        const isLit = pixelAt({
          pixels,
          x,
          y
        }).r > 0;
        if (isLit) {
          return true;
        }
      }
    }

    return false;
  }
  assert.ok(
    hasInk({
      from: 4,
      to: 30
    })
  );
  assert.ok(
    !hasInk({
      from: 40,
      to: 64
    })
  );
  context.font = "nonsense";
  assert.equal(context.font, "bold 24px sans-serif");
  context.textAlign = "right";
  assert.equal(context.textAlign, "right");
});

test("a library-shaped caller draws on the canvas it is handed", { skip: !IS_AVAILABLE }, () => {
  const canvas = createCanvas2D({
    width: 48,
    height: 32
  });
  // What a charting library does: read the size, draw bars with save/restore
  // and a clip, label them, listen for the pointer.
  function drawBars(target: typeof canvas) {
    const drawing = target.getContext("2d");
    if (!drawing) {
      return;
    }

    const { width, height } = target.getBoundingClientRect();
    drawing.clearRect(0, 0, width, height);
    drawing.save();
    drawing.beginPath();
    drawing.rect(0, 0, width, height);
    drawing.clip();
    for (const [i, value] of [0.5, 1, 0.25].entries()) {
      drawing.fillStyle = i === 1 ? "rgb(0, 128, 0)" : "blue";
      drawing.fillRect(4 + i * 14, height - value * height, 10, value * height);
    }

    drawing.restore();
  }

  drawBars(canvas);
  assertColor({
    actual: colorAt({
      canvas,
      x: 4 + 14 + 5,
      y: 1
    }),
    expected: GREEN
  });
  assertColor({
    actual: colorAt({
      canvas,
      x: 4 + 5,
      y: 1
    }),
    expected: CLEAR
  });
  assertColor({
    actual: colorAt({
      canvas,
      x: 4 + 5,
      y: 30
    }),
    expected: BLUE
  });
  canvas.width = 48;
  assertColor({
    actual: colorAt({
      canvas,
      x: 4 + 14 + 5,
      y: 1
    }),
    expected: CLEAR
  });
});

test("a dashed line leaves gaps, and Path2D fills and strokes with the transform in force", { skip: !IS_AVAILABLE }, () => {
  const { canvas, context } = canvasOf();
  context.strokeStyle = "blue";
  context.lineWidth = 2;
  context.setLineDash([4, 4]);
  assert.deepEqual(context.getLineDash(), [4, 4]);
  context.beginPath();
  context.moveTo(0, 4);
  context.lineTo(SIZE, 4);
  context.stroke();
  assertColor({
    actual: colorAt({
      canvas,
      x: 2,
      y: 4
    }),
    expected: BLUE
  });
  assertColor({
    actual: colorAt({
      canvas,
      x: 6,
      y: 4
    }),
    expected: CLEAR
  });
  context.setLineDash([]);
  context.translate(0, 8);
  context.fillStyle = "red";
  context.fill(new Path2D("M 4 4 h 24 v 16 h -24 z"));
  assertColor({
    actual: colorAt({
      canvas,
      x: MIDDLE,
      y: 8 + 10
    }),
    expected: RED
  });
  assertColor({
    actual: colorAt({
      canvas,
      x: MIDDLE,
      y: 8 + 24
    }),
    expected: CLEAR
  });
});

test("isPointInStroke follows the line width, and strokeText draws an outline", { skip: !IS_AVAILABLE }, () => {
  const { canvas, context } = canvasOf(64);
  context.lineWidth = 6;
  context.beginPath();
  context.moveTo(4, 20);
  context.lineTo(60, 20);
  assert.equal(context.isPointInStroke(30, 22), true);
  assert.equal(context.isPointInStroke(30, 30), false);
  context.font = "bold 40px sans-serif";
  context.strokeStyle = "blue";
  context.lineWidth = 2;
  context.strokeText("O", 8, 60);
  const pixels = readPixels(canvas.target);
  const lit = pixels.bytes.filter((_byte, i) => i % pixels.bytesPerPixel === 0 && _byte > 100);
  assert.ok(lit.length > 20, "the outline of the text left no blue");
});

test("the xor operation clears where shapes overlap, and a clip limits a composited shape", { skip: !IS_AVAILABLE }, () => {
  const { canvas, context } = canvasOf();
  context.fillStyle = "red";
  context.fillRect(0, 0, 20, 20);
  context.globalCompositeOperation = "xor";
  context.fillStyle = "blue";
  context.fillRect(10, 10, 20, 20);
  assertColor({
    actual: colorAt({
      canvas,
      x: 15,
      y: 15
    }),
    expected: CLEAR
  });
  assertColor({
    actual: colorAt({
      canvas,
      x: 25,
      y: 25
    }),
    expected: BLUE
  });
  assertColor({
    actual: colorAt({
      canvas,
      x: 5,
      y: 5
    }),
    expected: RED
  });
  const clipped = canvasOf();
  clipped.context.fillStyle = "red";
  clipped.context.fillRect(0, 0, SIZE, SIZE);
  clipped.context.beginPath();
  clipped.context.rect(0, 0, MIDDLE, SIZE);
  clipped.context.clip();
  clipped.context.globalCompositeOperation = "destination-over";
  clipped.context.fillStyle = "blue";
  clipped.context.fillRect(0, 0, SIZE, SIZE);
  assertColor({
    actual: colorAt({
      canvas: clipped.canvas,
      x: 4,
      y: 4
    }),
    expected: RED
  });
});

test("the bar chart of the example draws through the 2D API alone", { skip: !IS_AVAILABLE }, async () => {
  const { drawBarChart } = await import("#examples/win2d/bar-chart.ts");
  const canvas = createCanvas2D({
    width: 120,
    height: 100
  });
  drawBarChart({
    canvas,
    labels: ["a", "b", "c", "d"],
    values: [3, 7, 4, 9]
  });
  const tall = colorAt({
    canvas,
    x: 24 + 18 * 3 + 9,
    y: 60
  });
  assert.ok(tall.a === 255 && tall.b > tall.r, `the tallest bar is ${JSON.stringify(tall)}`);
  assertColor({
    actual: colorAt({
      canvas,
      x: 24 + 9,
      y: 30
    }),
    expected: CLEAR
  });
  const pixels = readPixels(canvas.target);
  let lit = 0;
  for (let y = 82; y < 98; y++) {
    for (let x = 24; x < 96; x++) {
      lit += pixelAt({
        pixels,
        x,
        y
      }).a > 0 ? 1 : 0;
    }
  }

  assert.ok(lit > 0, "no label under the axis");
  drawBarChart({
    canvas,
    labels: ["a"],
    values: [1]
  });
  assertColor({
    actual: colorAt({
      canvas,
      x: 24 + 18 * 3 + 9,
      y: 60
    }),
    expected: CLEAR
  });
});

test("a transform stays with its own drawing, and a clip stays where it was made", { skip: !IS_AVAILABLE }, () => {
  const { canvas, context } = canvasOf();
  context.fillStyle = "red";
  context.save();
  context.translate(MIDDLE, 0);
  context.fillRect(0, 0, 4, 4);
  context.restore();
  context.fillRect(0, MIDDLE, 4, 4);
  context.beginPath();
  context.rect(0, 0, 8, 8);
  context.clip();
  context.translate(MIDDLE, MIDDLE);
  context.fillStyle = "blue";
  context.fillRect(-MIDDLE, -MIDDLE, SIZE, SIZE);
  assertColor({
    actual: colorAt({
      canvas,
      x: MIDDLE + 1,
      y: 1
    }),
    expected: RED
  });
  assertColor({
    actual: colorAt({
      canvas,
      x: 1,
      y: MIDDLE + 1
    }),
    expected: RED
  });
  assertColor({
    actual: colorAt({
      canvas,
      x: 2,
      y: 2
    }),
    expected: BLUE
  });
  assertColor({
    actual: colorAt({
      canvas,
      x: 10,
      y: 10
    }),
    expected: CLEAR
  });
});
