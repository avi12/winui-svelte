import { roInitialize } from "@microsoft/dynwinrt";
import { canvasOf, colorAt, IS_AVAILABLE, MIDDLE } from "#src/win2d/context-2d/context-2d/test-support/fixtures.js";
import { Path2D } from "#src/win2d/context-2d/geometry/path.js";
import { initWindowsAppSdk } from "#src/window/bootstrap/bootstrap.js";
import assert from "node:assert/strict";
import { test } from "node:test";

if (IS_AVAILABLE) {
  roInitialize();
  initWindowsAppSdk();
}

test("a whole circle fills as its traced path would, under any transform", { skip: !IS_AVAILABLE }, () => {
  function drawn(isTraced: boolean) {
    const { canvas, context } = canvasOf();
    context.fillStyle = "red";
    context.translate(MIDDLE, MIDDLE);
    context.beginPath();
    context.scale(2, 1);
    context.arc(0, 0, 6, 0, Math.PI * 2);
    context.rotate(Math.PI / 2);

    if (isTraced) {
      // A second subpath that fills nothing: the path is no longer one ellipse.
      context.moveTo(0, 0);
      context.lineTo(0, 0);
    }

    context.fill();
    const shape = new Path2D();
    shape.arc(0, -10, 3, 0, Math.PI * 2);
    context.fill(shape);
    return [[0, 0], [10, 0], [-10, 0], [0, 5], [0, 8], [14, 0], [10, 1]].map(([x = 0, y = 0]) => colorAt({
      canvas,
      x: MIDDLE + x,
      y: MIDDLE + y
    }).a > 127);
  }

  assert.deepEqual(drawn(false), drawn(true));
  assert.deepEqual(drawn(false).slice(0, 3), [true, true, true]);
});
