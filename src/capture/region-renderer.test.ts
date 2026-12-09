import { createRegionRenderer } from "./region-renderer.ts";
import { roInitialize } from "@microsoft/dynwinrt";
import { bitmapFromColors, sharedDevice } from "#src/win2d/canvas/resources.js";
import { initWindowsAppSdk } from "#src/window/bootstrap/bootstrap.js";
import {
  CanvasImageInterpolation
} from "#winui/microsoft/graphics/canvas/CanvasImageInterpolation";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";

// The read back of a captured picture, headless: a made bitmap stands in for the
// captured one. Skipped where Win2D was not restored or the bindings not built.

const ROOT = path.join(import.meta.dirname, "..", "..");
const IS_AVAILABLE = existsSync(path.join(ROOT, ".winapp", "bin", process.arch, "Microsoft.Graphics.Canvas.dll"))
  && existsSync(path.join(ROOT, "dist", "bindings", "microsoft", "graphics", "canvas", "CanvasDevice.js"));
const SIZE = {
  width: 2,
  height: 2
};

test("each render gives RGBA bytes of its own", { skip: !IS_AVAILABLE }, () => {
  roInitialize();
  initWindowsAppSdk();
  const device = sharedDevice();
  const renderer = createRegionRenderer({
    device,
    interpolation: CanvasImageInterpolation.Linear
  });
  function rendered(red: number) {
    const bitmap = bitmapFromColors({
      creator: device,
      colors: Array.from({ length: SIZE.width * SIZE.height }, () => ({
        a: 255,
        r: red,
        g: 2,
        b: 3
      })),
      ...SIZE
    });
    const whole = {
      x: 0,
      y: 0,
      ...SIZE
    };
    const pixels = renderer.render({
      bitmap,
      plan: {
        source: whole,
        destination: whole
      },
      size: SIZE
    });
    bitmap.close();
    return pixels;
  }

  const first = rendered(10);
  const second = rendered(20);
  renderer.close();
  assert.equal(first.byteLength, SIZE.width * SIZE.height * 4);
  assert.deepEqual([...first.subarray(0, 4)], [10, 2, 3, 255]);
  assert.deepEqual([...second.subarray(0, 4)], [20, 2, 3, 255]);
});
