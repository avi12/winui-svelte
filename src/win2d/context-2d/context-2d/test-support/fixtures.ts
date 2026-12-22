import { IS_AVAILABLE } from "#src/win2d/test-support/availability.js";
import { pixelAt, readPixels } from "#src/win2d/canvas/resources.js";
import { createCanvas2D } from "#src/win2d/context-2d/element/canvas-element.js";
import assert from "node:assert/strict";

// The Canvas 2D context, headless: a canvas draws on a render target without a
// window, so each test draws and reads the pixels back. Skipped where the Win2D
// library was not restored (bun run restore) or the bindings were not built
// (bun run build).

export const SIZE = 32;

export const MIDDLE = SIZE / 2;

const SLACK = 3;

export { IS_AVAILABLE };

export const RED = {
  a: 255,
  r: 255,
  g: 0,
  b: 0
};

export const GREEN = {
  a: 255,
  r: 0,
  g: 128,
  b: 0
};

export const BLUE = {
  a: 255,
  r: 0,
  g: 0,
  b: 255
};

export const CLEAR = {
  a: 0,
  r: 0,
  g: 0,
  b: 0
};

export function canvasOf(size = SIZE) {
  const canvas = createCanvas2D({
    width: size,
    height: size
  });
  const context = canvas.getContext("2d");
  assert.ok(context);
  return {
    canvas,
    context
  };
}

export function colorAt({ canvas, x, y }: {
  canvas: ReturnType<typeof createCanvas2D>;
  x: number;
  y: number;
}) {
  return pixelAt({
    pixels: readPixels(canvas.target),
    x,
    y
  });
}

export function assertColor({ actual, expected }: {
  actual: ReturnType<typeof pixelAt>;
  expected: typeof RED;
}) {
  for (const channel of ["a", "r", "g", "b"] as const) {
    assert.ok(Math.abs(actual[channel] - expected[channel]) <= SLACK, `${JSON.stringify(actual)} is not ${JSON.stringify(expected)}`);
  }
}
