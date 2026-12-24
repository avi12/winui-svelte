import { roInitialize } from "@microsoft/dynwinrt";
import { bitmapFromColors } from "#src/win2d/canvas/resources.js";
import { ImageData } from "#src/win2d/context-2d/content/image-data.js";
import { assertColor } from "#src/win2d/test-support/assert-color.js";
import { BLUE, canvasOf, CLEAR, colorAt, GREEN, IS_AVAILABLE, MIDDLE, RED, SIZE } from "#src/win2d/context-2d/context-2d/test-support/fixtures.js";
import { initWindowsAppSdk } from "#src/window/bootstrap/bootstrap.js";
import assert from "node:assert/strict";
import { test } from "node:test";

if (IS_AVAILABLE) {
  roInitialize();
  initWindowsAppSdk();
}

test("translate, scale, rotate and setTransform move what is drawn", { skip: !IS_AVAILABLE }, () => {
  const { canvas, context } = canvasOf();
  context.fillStyle = "red";
  context.translate(8, 8);
  context.scale(2, 2);
  context.fillRect(0, 0, 4, 4);
  assert.deepEqual(
    [context.getTransform().a, context.getTransform().d, context.getTransform().e, context.getTransform().f],
    [2, 2, 8, 8]
  );
  assertColor({
    actual: colorAt({
      canvas,
      x: 12,
      y: 12
    }),
    expected: RED
  });
  assertColor({
    actual: colorAt({
      canvas,
      x: 4,
      y: 4
    }),
    expected: CLEAR
  });
  context.setTransform(1, 0, 0, 1, 0, 0);
  context.fillStyle = "blue";
  context.fillRect(0, 0, 2, 2);
  assertColor({
    actual: colorAt({
      canvas,
      x: 1,
      y: 1
    }),
    expected: BLUE
  });
  context.resetTransform();
  context.translate(MIDDLE, MIDDLE);
  context.rotate(Math.PI / 2);
  context.fillStyle = "green";
  context.fillRect(0, 0, 8, 2);
  assertColor({
    actual: colorAt({
      canvas,
      x: MIDDLE - 1,
      y: MIDDLE + 6
    }),
    expected: GREEN
  });
});

test("clip limits drawing to the path, until restore", { skip: !IS_AVAILABLE }, () => {
  const { canvas, context } = canvasOf();
  context.save();
  context.beginPath();
  context.rect(0, 0, MIDDLE, SIZE);
  context.clip();
  context.fillStyle = "red";
  context.fillRect(0, 0, SIZE, SIZE);
  context.restore();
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
    expected: CLEAR
  });
  context.fillStyle = "blue";
  context.fillRect(SIZE - 8, 0, 8, 8);
  assertColor({
    actual: colorAt({
      canvas,
      x: SIZE - 4,
      y: 4
    }),
    expected: BLUE
  });
});

test("globalAlpha makes drawing translucent", { skip: !IS_AVAILABLE }, () => {
  const { canvas, context } = canvasOf();
  context.fillStyle = "white";
  context.fillRect(0, 0, SIZE, SIZE);
  context.globalAlpha = 0.5;
  context.fillStyle = "black";
  context.fillRect(0, 0, MIDDLE, SIZE);
  const half = colorAt({
    canvas,
    x: 4,
    y: 4
  });
  assert.ok(Math.abs(half.r - 128) < 8 && half.a === 255, JSON.stringify(half));
  context.globalAlpha = 2;
  assert.equal(context.globalAlpha, 0.5);
});

test("globalCompositeOperation and clearRect combine with what is drawn", { skip: !IS_AVAILABLE }, () => {
  const { canvas, context } = canvasOf();
  context.fillStyle = "red";
  context.fillRect(0, 0, SIZE, SIZE);
  context.clearRect(0, 0, MIDDLE, SIZE);
  assertColor({
    actual: colorAt({
      canvas,
      x: 4,
      y: 4
    }),
    expected: CLEAR
  });
  assertColor({
    actual: colorAt({
      canvas,
      x: SIZE - 4,
      y: 4
    }),
    expected: RED
  });
  context.globalCompositeOperation = "destination-over";
  context.fillStyle = "blue";
  context.fillRect(0, 0, SIZE, SIZE);
  assertColor({
    actual: colorAt({
      canvas,
      x: 4,
      y: 4
    }),
    expected: BLUE
  });
  assertColor({
    actual: colorAt({
      canvas,
      x: SIZE - 4,
      y: 4
    }),
    expected: RED
  });
  context.globalCompositeOperation = "plus-darker";
  assert.equal(context.globalCompositeOperation, "destination-over");
});

test("a shadow is drawn behind a shape", { skip: !IS_AVAILABLE }, () => {
  const { canvas, context } = canvasOf();
  context.shadowColor = "blue";
  context.shadowOffsetX = 10;
  context.fillStyle = "red";
  context.fillRect(2, 8, 8, 8);
  assertColor({
    actual: colorAt({
      canvas,
      x: 5,
      y: 12
    }),
    expected: RED
  });
  assertColor({
    actual: colorAt({
      canvas,
      x: 16,
      y: 12
    }),
    expected: BLUE
  });
});

test("drawImage takes three, five or nine arguments, from a bitmap or a canvas", { skip: !IS_AVAILABLE }, () => {
  const { canvas, context } = canvasOf();
  const colors = Array.from({ length: 4 * 4 }, (_color, i) => i % 4 < 2 ? RED : BLUE);
  const bitmap = bitmapFromColors({
    creator: canvas.device,
    colors,
    width: 4,
    height: 4
  });
  context.imageSmoothingEnabled = false;
  context.drawImage(bitmap, 0, 0);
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
      x: 3,
      y: 1
    }),
    expected: BLUE
  });
  context.drawImage(bitmap, 8, 8, 16, 16);
  assertColor({
    actual: colorAt({
      canvas,
      x: 10,
      y: 10
    }),
    expected: RED
  });
  assertColor({
    actual: colorAt({
      canvas,
      x: 22,
      y: 10
    }),
    expected: BLUE
  });
  context.drawImage(bitmap, 2, 0, 2, 4, 24, 24, 8, 8);
  assertColor({
    actual: colorAt({
      canvas,
      x: 26,
      y: 26
    }),
    expected: BLUE
  });
  const other = canvasOf();
  other.context.drawImage(canvas, 0, 0);
  assertColor({
    actual: colorAt({
      canvas: other.canvas,
      x: 1,
      y: 1
    }),
    expected: RED
  });
  assert.throws(() => context.drawImage(bitmap, 0, 0, 1, 1, 1), RangeError);
});

test("a canvas can be drawn onto itself", { skip: !IS_AVAILABLE }, () => {
  const { canvas, context } = canvasOf();
  context.fillStyle = "red";
  context.fillRect(0, 0, 8, 8);
  context.drawImage(canvas, 0, 0, 8, 8, 16, 16, 8, 8);
  assertColor({
    actual: colorAt({
      canvas,
      x: 20,
      y: 20
    }),
    expected: RED
  });
});

test("getImageData and putImageData round trip, and createImageData is blank", { skip: !IS_AVAILABLE }, () => {
  const { canvas, context } = canvasOf();
  context.fillStyle = "rgba(255, 0, 0, 0.5)";
  context.fillRect(0, 0, 4, 4);
  const image = context.getImageData(0, 0, 4, 4);
  assert.equal(image.width, 4);
  assert.equal(image.data.length, 4 * 4 * 4);
  assert.ok(Math.abs((image.data[0] ?? 0) - 255) <= 2, `red ${String(image.data[0])}`);
  assert.ok(Math.abs((image.data[3] ?? 0) - 128) <= 2, `alpha ${String(image.data[3])}`);
  const blank = context.createImageData(2, 3);
  assert.equal(blank.data.length, 2 * 3 * 4);
  assert.ok(blank.data.every(value => value === 0));
  const painted = new ImageData(new Uint8ClampedArray([0, 0, 255, 255, 0, 255, 0, 255]), 2);
  context.putImageData(painted, 10, 10);
  assertColor({
    actual: colorAt({
      canvas,
      x: 10,
      y: 10
    }),
    expected: BLUE
  });
  assertColor({
    actual: colorAt({
      canvas,
      x: 11,
      y: 10
    }),
    expected: {
      a: 255,
      r: 0,
      g: 255,
      b: 0
    }
  });
  const outside = context.getImageData(SIZE - 2, 0, 4, 1);
  assert.equal(outside.data[(2 * 4) + 3], 0);
});

test("patterns repeat an image", { skip: !IS_AVAILABLE }, () => {
  const { canvas, context } = canvasOf();
  const tile = bitmapFromColors({
    creator: canvas.device,
    colors: [RED, BLUE, BLUE, RED],
    width: 2,
    height: 2
  });
  context.fillStyle = context.createPattern(tile, "repeat") ?? "black";
  context.fillRect(0, 0, SIZE, SIZE);
  assertColor({
    actual: colorAt({
      canvas,
      x: 0,
      y: 0
    }),
    expected: RED
  });
  assertColor({
    actual: colorAt({
      canvas,
      x: 1,
      y: 0
    }),
    expected: BLUE
  });
  assertColor({
    actual: colorAt({
      canvas,
      x: 20,
      y: 20
    }),
    expected: RED
  });
  const once = canvasOf();
  once.context.fillStyle = once.context.createPattern(tile, "no-repeat") ?? "black";
  once.context.fillRect(0, 0, SIZE, SIZE);
  assertColor({
    actual: colorAt({
      canvas: once.canvas,
      x: 20,
      y: 20
    }),
    expected: CLEAR
  });
});
