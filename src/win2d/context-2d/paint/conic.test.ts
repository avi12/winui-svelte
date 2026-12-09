import { BoundedCache } from "#src/win2d/context-2d/content/bounded-cache.js";
import { createCanvas2D } from "#src/win2d/context-2d/element/canvas-element.js";
import { Surface } from "#src/win2d/context-2d/surface.js";
import { roInitialize } from "@microsoft/dynwinrt";
import {
  createRenderTarget,
  pixelAt,
  readPixels,
  sharedDevice
} from "#src/win2d/canvas/resources.js";
import { initWindowsAppSdk } from "#src/window/bootstrap/bootstrap.js";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";

// Conic gradients, headless: angles are clockwise from the x axis, as in a browser.

const SIZE = 64;
const MIDDLE = SIZE / 2;
const SLACK = 8;
const ROOT = path.join(import.meta.dirname, "..", "..", "..", "..");
const IS_AVAILABLE = existsSync(path.join(ROOT, ".winapp", "bin", process.arch, "Microsoft.Graphics.Canvas.dll"))
  && existsSync(path.join(ROOT, "dist", "bindings", "microsoft", "graphics", "canvas", "CanvasDevice.js"));
if (IS_AVAILABLE) {
  roInitialize();
  initWindowsAppSdk();
}

function contextOf() {
  const canvas = createCanvas2D({
    width: SIZE,
    height: SIZE
  });
  const context = canvas.getContext("2d");
  assert.ok(context);
  return {
    canvas,
    context
  };
}

// The pixel at an angle (in turns, clockwise from the right) and a distance from the middle.
function colorAround({ canvas, turns, distance = 20 }: {
  canvas: ReturnType<typeof createCanvas2D>;
  turns: number;
  distance?: number;
}) {
  const radians = turns * 2 * Math.PI;
  return pixelAt({
    pixels: readPixels(canvas.target),
    x: Math.floor(MIDDLE + distance * Math.cos(radians)),
    y: Math.floor(MIDDLE + distance * Math.sin(radians))
  });
}

function assertRed({ canvas, turns, red, distance }: {
  canvas: ReturnType<typeof createCanvas2D>;
  turns: number;
  red: number;
  distance?: number;
}) {
  const actual = colorAround({
    canvas,
    turns,
    ...(distance === undefined ? {} : { distance })
  });
  assert.ok(Math.abs(actual.r - red) <= SLACK, `${turns} turns: ${JSON.stringify(actual)} has not red ${red}`);
}

function paintRamp({ startAngle = 0, scale = 1 }: {
  startAngle?: number;
  scale?: number;
} = {}) {
  const { canvas, context } = contextOf();
  context.scale(scale, scale);
  const gradient = context.createConicGradient(startAngle, MIDDLE / scale, MIDDLE / scale);
  gradient.addColorStop(0, "black");
  gradient.addColorStop(1, "red");
  context.fillStyle = gradient;
  context.fillRect(0, 0, SIZE / scale, SIZE / scale);
  return canvas;
}

test("a conic gradient runs clockwise from its start angle, out to the corners", { skip: !IS_AVAILABLE }, () => {
  const canvas = paintRamp();
  for (const turns of [0.125, 0.375, 0.625, 0.875]) {
    assertRed({
      canvas,
      turns,
      red: turns * 255
    });
    assertRed({
      canvas,
      turns,
      red: turns * 255,
      distance: 42
    });
  }
});

test("a conic gradient follows its start angle and the transform", { skip: !IS_AVAILABLE }, () => {
  const turned = paintRamp({ startAngle: Math.PI / 2 });
  assertRed({
    canvas: turned,
    turns: 0.5,
    red: 0.25 * 255
  });
  const scaled = paintRamp({ scale: 4 });
  assertRed({
    canvas: scaled,
    turns: 0.625,
    red: 0.625 * 255
  });
});

test("conic stops can step, fade and clamp, and a stroke takes the gradient", { skip: !IS_AVAILABLE }, () => {
  const { canvas, context } = contextOf();
  const gradient = context.createConicGradient(0, MIDDLE, MIDDLE);
  gradient.addColorStop(0.25, "red");
  gradient.addColorStop(0.5, "red");
  gradient.addColorStop(0.5, "rgba(0, 0, 255, 0.5)");
  context.strokeStyle = gradient;
  context.lineWidth = 8;
  context.beginPath();
  context.arc(MIDDLE, MIDDLE, 20, 0, 2 * Math.PI);
  context.stroke();
  const before = colorAround({
    canvas,
    turns: 0.1
  });
  const after = colorAround({
    canvas,
    turns: 0.75
  });
  assert.deepEqual([before.r, before.a], [255, 255]);
  assert.ok(Math.abs(after.a - 128) <= 2 && Math.abs(after.b - 128) <= 2 && after.r === 0, JSON.stringify(after));
  const hole = colorAround({
    canvas,
    turns: 0.1,
    distance: 2
  });
  assert.equal(hole.a, 0);
});

test("a conic gradient without stops paints nothing, and its numbers must be finite", { skip: !IS_AVAILABLE }, () => {
  const { canvas, context } = contextOf();
  context.fillStyle = context.createConicGradient(0, MIDDLE, MIDDLE);
  context.fillRect(0, 0, SIZE, SIZE);
  const untouched = colorAround({
    canvas,
    turns: 0
  });
  assert.equal(untouched.a, 0);
  assert.throws(() => context.createConicGradient(Number.NaN, 0, 0), TypeError);
});

test("a resize closes the conic bitmaps a canvas kept", { skip: !IS_AVAILABLE }, () => {
  const surface = new Surface({
    device: sharedDevice(),
    width: SIZE,
    height: SIZE
  });
  let isClosed = false;
  surface.conicBitmaps.get({
    key: "kept",
    bytes: 1,
    create() {
      const bitmap = createRenderTarget({
        creator: surface.device,
        width: 1,
        height: 1
      });
      const close = bitmap.close.bind(bitmap);
      bitmap.close = () => {
        isClosed = true;
        close();
      };

      return bitmap;
    }
  });
  surface.reset({
    width: SIZE,
    height: SIZE
  });
  assert.ok(isClosed);
});

test("a bounded cache reuses, closes the least recently used, and empties", () => {
  const closed: string[] = [];
  const cache = new BoundedCache<{ close(): void }>(20);
  const get = (key: string) => cache.get({
    key,
    bytes: 10,
    create: () => ({
      close() {
        closed.push(key);
      }
    })
  });
  const first = get("a");
  get("b");
  assert.equal(get("a"), first);
  get("c");
  assert.deepEqual(closed, ["b"]);
  cache.clear();
  assert.deepEqual(closed, ["b", "a", "c"]);
});
