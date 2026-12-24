import { drawInsetShadows, insetHole } from "./inset-shadow.ts";
import { clear } from "#src/win2d/canvas/draw.js";
import { createRenderTarget, pixelAt, readPixels, sharedDevice } from "#src/win2d/canvas/resources.js";
import type { ShadowLayer } from "#src/css/parse/paint/box-shadow.js";
import { initWindowsAppSdk } from "#src/window/bootstrap/bootstrap.js";
import { roInitialize } from "@microsoft/dynwinrt";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";

// Inset shadows, headless: drawn on a render target and read back. Skipped
// where the Win2D library or the bindings are not there.

const SIZE = 40;
const ROOT = path.join(import.meta.dirname, "..", "..", "..");
const IS_AVAILABLE = existsSync(path.join(ROOT, ".winapp", "bin", process.arch, "Microsoft.Graphics.Canvas.dll"))
  && existsSync(path.join(ROOT, "dist", "bindings", "microsoft", "graphics", "canvas", "CanvasDevice.js"));
if (IS_AVAILABLE) {
  roInitialize();
  initWindowsAppSdk();
}

function boxOf(radius: number) {
  return {
    width: SIZE,
    height: SIZE,
    radii: Array.from({ length: 4 }, () => ({
      x: radius,
      y: radius
    }))
  };
}

const LAYER: ShadowLayer = {
  x: 0,
  y: 0,
  blur: 0,
  spread: 0,
  color: "#FF0000FF"
};

function alphasOf({ layer, radius = 0, points }: {
  layer: Partial<ShadowLayer>;
  radius?: number;
  points: readonly (readonly [number, number])[];
}) {
  const target = createRenderTarget({
    creator: sharedDevice(),
    width: SIZE,
    height: SIZE
  });
  const session = target.createDrawingSession();
  clear({
    session,
    color: {
      a: 0,
      r: 0,
      g: 0,
      b: 0
    }
  });
  drawInsetShadows({
    session,
    layers: [{
      ...LAYER,
      ...layer
    }],
    box: boxOf(radius)
  });
  session.close();
  const pixels = readPixels(target);
  return points.map(([x, y]) => pixelAt({
    pixels,
    x,
    y
  })?.a ?? -1);
}

test("the hole is the box within the spread, moved by the offset, and its corners shrink with it", () => {
  assert.deepEqual(
    insetHole({
    layer: {
      ...LAYER,
      x: 2,
      y: 3,
      spread: 4
    },
    box: boxOf(6)
  }), {
    x: 6,
    y: 7,
    width: 32,
    height: 32,
    radii: boxOf(2).radii
  }
  );
});

test("a spread is a frame inside the box, and an offset is one side of it", { skip: !IS_AVAILABLE }, () => {
  assert.deepEqual(
    alphasOf({
    layer: {
       spread: 5 
    },
    points: [[2, 20], [20, 2], [37, 20], [20, 20]]
  }), [255, 255, 255, 0]
  );
  assert.deepEqual(
    alphasOf({
    layer: {
       y: 6 
    },
    points: [[20, 2], [20, 37], [2, 20]]
  }), [255, 0, 0]
  );
});

test("a blur fades inwards, and a round corner keeps it inside", { skip: !IS_AVAILABLE }, () => {
  const [edge = 0, inner = 0, middle = 0] = alphasOf({
    layer: {
       blur: 8 
    },
    points: [[0, 20], [4, 20], [20, 20]]
  });
  assert.ok(edge > inner && inner > middle && middle === 0, `${edge}, ${inner}, ${middle}`);
  assert.deepEqual(
    alphasOf({
    layer: {
       spread: 20 
    },
    radius: 20,
    points: [[1, 1], [20, 20]]
  }), [0, 255]
  );
});
