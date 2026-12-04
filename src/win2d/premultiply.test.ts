import { premultiply } from "./premultiply.ts";
import assert from "node:assert/strict";
import { test } from "node:test";

const BYTES = 256;

test("premultiply rounds every channel and alpha as the division would", () => {
  const source = new Uint8Array(BYTES * BYTES * 4);
  for (let i = 0; i < BYTES * BYTES; i++) {
    const channel = i % BYTES;
    source.set([channel, BYTES - 1 - channel, channel, Math.floor(i / BYTES)], i * 4);
  }

  const expected = source.map((value, i) => i % 4 === 3 ? value : Math.round(value * (source[i - (i % 4) + 3] ?? 0) / 255));
  const target = new Uint8Array(source.length);
  premultiply({
    source,
    target,
    isSwapped: false
  });
  assert.deepEqual(target, expected);
});

test("premultiply swaps red and blue, also in place", () => {
  const pixels = new Uint8Array([200, 100, 50, 128]);
  premultiply({
    source: pixels,
    target: pixels,
    isSwapped: true
  });
  assert.deepEqual([...pixels], [25, 50, 100, 128]);
});
