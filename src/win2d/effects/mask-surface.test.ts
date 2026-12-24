import { drawMaskLayers } from "./mask-surface.ts";
import { maskLayersOf } from "#src/css/parse/paint/mask/mask-longhands.js";
import { clear } from "#src/win2d/canvas/draw.js";
import { bitmapFromColors, createRenderTarget, pixelAt, readPixels, sharedDevice } from "#src/win2d/canvas/resources.js";
import { initWindowsAppSdk } from "#src/window/bootstrap/bootstrap.js";
import { roInitialize } from "@microsoft/dynwinrt";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";

// The layers of a mask, headless: drawn on a render target whose alpha is read
// back. Skipped where the Win2D library or the bindings are not there.

const WIDTH = 40;
const HEIGHT = 20;
const SLACK = 6;
const OPAQUE = 255;
const ROOT = path.join(import.meta.dirname, "..", "..", "..");
const IS_AVAILABLE = existsSync(path.join(ROOT, ".winapp", "bin", process.arch, "Microsoft.Graphics.Canvas.dll"))
  && existsSync(path.join(ROOT, "dist", "bindings", "microsoft", "graphics", "canvas", "CanvasDevice.js"));
if (IS_AVAILABLE) {
  roInitialize();
  initWindowsAppSdk();
}

// A 10 by 10 image, white on its left half and clear (or black) on its right.
function halves({ right }: {
  right: number;
}) {
  return bitmapFromColors({
    creator: sharedDevice(),
    colors: Array.from({ length: 100 }, (_unused, iPixel) => {
      const isLeft = iPixel % 10 < 5;
      const shade = isLeft ? OPAQUE : 0;
      return {
        a: isLeft ? OPAQUE : right,
        r: shade,
        g: shade,
        b: shade
      };
    }),
    width: 10,
    height: 10
  });
}

function alphasOf({ values, points, padding = 0 }: {
  values: Record<string, string>;
  points: readonly (readonly [number, number])[];
  padding?: number;
}) {
  const result = maskLayersOf(new Map(Object.entries(values)));
  assert.ok(result.isValid, result.isValid ? "" : result.reason);
  const target = createRenderTarget({
    creator: sharedDevice(),
    width: WIDTH,
    height: HEIGHT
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
  function boxOf(name: string | undefined) {
    const inset = name === "content-box" ? padding : 0;
    return {
      x: inset,
      y: inset,
      width: WIDTH - 2 * inset,
      height: HEIGHT - 2 * inset
    };
  }
  drawMaskLayers({
    session,
    layers: result.layers,
    size: {
      width: WIDTH,
      height: HEIGHT
    },
    placementOf: ({ origin, clip }) => ({
      area: boxOf(origin),
      clip: boxOf(clip)
    }),
    bitmaps: new Map([["half.png", halves({ right: 0 })], ["black.png", halves({ right: OPAQUE })]])
  });
  session.close();
  const pixels = readPixels(target);
  return points.map(([x, y]) => pixelAt({
    pixels,
    x,
    y
  })?.a ?? -1);
}

function assertAlphas({ actual, expected }: {
  actual: readonly number[];
  expected: readonly number[];
}) {
  const isNear = actual.length === expected.length && actual.every((alpha, i) => Math.abs(alpha - (expected[i] ?? -1)) <= SLACK);
  assert.ok(isNear, `${JSON.stringify(actual)} is not near ${JSON.stringify(expected)}`);
}

const rows: [string, Record<string, string>, readonly (readonly [number, number])[], number[], number?][] = [
  ["an image tiles from the top left at its own size", { "mask-image": "url(half.png)" }, [[2, 2], [7, 2], [12, 15], [17, 15]], [255, 0, 255, 0]],
  ["once, at the right, twice as large", {
    "mask-image": "url(half.png)",
    "mask-size": "20px",
    "mask-repeat": "no-repeat",
    "mask-position": "right"
  }, [[5, 10], [25, 10], [35, 10]], [0, 255, 0]],
  ["the content box holds the image and the clip", {
    "mask-image": "linear-gradient(black, black)",
    "mask-origin": "content-box",
    "mask-clip": "content-box"
  }, [[1, 1], [20, 10], [38, 18]], [0, 255, 0], 4],
  ["a gradient with a stop in px is measured in px", { "mask-image": "linear-gradient(to right, transparent, black 10px)" }, [[0, 5], [5, 5], [30, 5]], [13, 140, 255]],
  ["a gradient from the far side with a stop in px waits for the tile", { "mask-image": "linear-gradient(to left, transparent, black 10px)" }, [[39, 5], [34, 5], [10, 5]], [13, 140, 255]],
  ["a repeating gradient repeats", { "mask-image": "repeating-linear-gradient(to right, black 0%, black 25%, transparent 25%, transparent 50%)" }, [[5, 5], [15, 5], [25, 5], [35, 5]], [255, 0, 255, 0]],
  ["add keeps both", {
    "mask-image": "linear-gradient(to right, black 50%, transparent 50%), linear-gradient(black 50%, transparent 50%)"
  }, [[5, 5], [5, 15], [35, 5], [35, 15]], [255, 255, 255, 0]],
  ["intersect keeps what both cover", {
    "mask-image": "linear-gradient(to right, black 50%, transparent 50%), linear-gradient(black 50%, transparent 50%)",
    "mask-composite": "intersect"
  }, [[5, 5], [5, 15], [35, 5], [35, 15]], [255, 0, 0, 0]],
  ["subtract keeps the first where the second is not", {
    "mask-image": "linear-gradient(to right, black 50%, transparent 50%), linear-gradient(black 50%, transparent 50%)",
    "mask-composite": "subtract"
  }, [[5, 5], [5, 15], [35, 5], [35, 15]], [0, 255, 0, 0]],
  ["exclude keeps what one covers", {
    "mask-image": "linear-gradient(to right, black 50%, transparent 50%), linear-gradient(black 50%, transparent 50%)",
    "mask-composite": "exclude"
  }, [[5, 5], [5, 15], [35, 5], [35, 15]], [0, 255, 255, 0]],
  ["alpha takes a black pixel for solid", { "mask-image": "url(black.png)" }, [[2, 2], [7, 2]], [255, 255]],
  ["luminance takes a black pixel for clear", {
    "mask-image": "url(black.png)",
    "mask-mode": "luminance"
  }, [[2, 2], [7, 2]], [255, 0]]
];

for (const [name, values, points, expected, padding = 0] of rows) {
  test(`mask layers: ${name}`, { skip: !IS_AVAILABLE }, () => assertAlphas({
    actual: alphasOf({
      values,
      points,
      padding
    }),
    expected
  }));
}
