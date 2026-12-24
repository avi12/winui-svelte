import { conicBitmapPixels, conicBitmapSize, conicCenter, LARGEST_SIDE } from "./conic-bitmap.ts";
import { parseGradient } from "#src/css/parse/paint/gradients.js";
import type { Gradient } from "#src/css/parse/paint/gradients.js";
import assert from "node:assert/strict";
import { test } from "node:test";

const SIDE = 64;

// The premultiplied BGRA of pixels of a square conic bitmap, as "r,g,b,a".
function pixelsOf(text: string) {
  const result = parseGradient(text);
  assert.ok(result.isValid, result.isValid ? "" : result.reason);
  const gradient: Gradient = result.gradient;
  assert.ok(gradient.kind === "conic");
  const pixels = conicBitmapPixels({
    spec: gradient.spec,
    width: SIDE,
    height: SIDE,
    aspect: 1,
    center: conicCenter({
      spec: gradient.spec,
      width: SIDE,
      height: SIDE
    })
  });
  return ({ x, y }: {
    x: number;
    y: number;
  }) => {
    const start = (y * SIDE + x) * 4;
    const [blue, green, red, alpha] = pixels.subarray(start, start + 4);
    return `${red},${green},${blue},${alpha}`;
  };
}

const RED = "255,0,0,255";
const BLUE = "0,0,255,255";
// Just inside each quarter, clockwise from the top.
const QUARTERS = [{
  x: 48,
  y: 16
}, {
  x: 48,
  y: 48
}, {
  x: 16,
  y: 48
}, {
  x: 16,
  y: 16
}];

test("a conic gradient turns clockwise from the top", () => {
  const pixel = pixelsOf("conic-gradient(red 0 90deg, blue 90deg)");
  assert.deepEqual(QUARTERS.map(pixel), [RED, BLUE, BLUE, BLUE]);
});

test("from turns the start", () => {
  const pixel = pixelsOf("conic-gradient(from 90deg, red 0 25%, blue 25%)");
  assert.deepEqual(QUARTERS.map(pixel), [BLUE, RED, BLUE, BLUE]);
});

test("a center in px turns around that point of the element", () => {
  const pixel = pixelsOf("conic-gradient(at 0px 0px, red 0 90deg, blue 90deg)");
  assert.deepEqual(QUARTERS.map(pixel), [BLUE, BLUE, BLUE, BLUE]);
  const turned = pixelsOf("conic-gradient(at 0px 0px, red 0 135deg, blue 135deg)");
  assert.deepEqual(QUARTERS.map(turned)[0], RED);
});

test("a repeating conic gradient repeats its span", () => {
  const pixel = pixelsOf("repeating-conic-gradient(red 0 90deg, blue 90deg 180deg)");
  assert.deepEqual(QUARTERS.map(pixel), [RED, BLUE, RED, BLUE]);
});

test("a conic bitmap keeps the element's shape within its largest side", () => {
  assert.deepEqual(
    conicBitmapSize({
    width: 4000,
    height: 1000,
    scale: 2
  }), {
    width: LARGEST_SIDE,
    height: 256,
    aspect: 4
  }
  );
  assert.equal(
    conicBitmapSize({
    width: 100,
    height: 100,
    scale: 1
  }).width, 128
  );
});
