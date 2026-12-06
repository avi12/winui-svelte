import { straightRgbaOf } from "./render-preview.ts";
import assert from "node:assert/strict";
import { test } from "node:test";

test("a render's premultiplied BGRA becomes straight RGBA", () => {
  const bgra = new Uint8Array([
    // Half-transparent red, premultiplied.
    0, 0, 128, 128,
    // Opaque blue and a fully clear pixel stay as they are, swapped.
    255, 0, 0, 255,
    0, 0, 0, 0
  ]);
  assert.deepEqual([...straightRgbaOf(bgra)], [255, 0, 0, 128, 0, 0, 255, 255, 0, 0, 0, 0]);
});
