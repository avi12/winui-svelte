import assert from "node:assert/strict";
import { test } from "node:test";
import { fromPcm16, mixToMono, peakOf, spreadToChannels, toPcm16 } from "./pcm.ts";

test("PCM16 is little-endian, clips past full scale and reads back", () => {
  const bytes = toPcm16(new Float32Array([0, 1, -1, 2, -2, 0.5]));
  assert.deepEqual([...bytes.subarray(0, 6)], [0, 0, 0xff, 0x7f, 0x01, 0x80]);
  const back = fromPcm16(bytes);
  assert.deepEqual([...back].map(sample => Math.round(sample * 1000) / 1000), [0, 1, -1, 1, -1, 0.5]);
  assert.equal(fromPcm16(new Uint8Array([1, 0, 9])).length, 1);
});

test("the mono mix averages each frame's channels, and spreading copies it back", () => {
  const mono = mixToMono({
    samples: new Float32Array([1, 0, 0.5, 0.5, -1, 1]),
    channels: 2
  });
  assert.deepEqual([...mono], [0.5, 0.5, 0]);
  assert.deepEqual([...spreadToChannels({
    samples: new Float32Array([0.25, -0.5]),
    channels: 2
  })], [0.25, 0.25, -0.5, -0.5]);
});

test("the peak is the largest magnitude, 0 for nothing", () => {
  assert.equal(peakOf(new Float32Array([0.1, -0.75, 0.5])), 0.75);
  assert.equal(peakOf(new Float32Array(0)), 0);
});
