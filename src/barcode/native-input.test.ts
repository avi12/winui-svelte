import { Symbology } from "./barcode-types.ts";
import { detectCodes } from "./native.ts";
import native from "#barcode-native";
import { BYTES_PER_PIXEL } from "#src/web-apis/shape-detection/text/text-geometry.js";
import assert from "node:assert/strict";
import { test } from "node:test";

const SIDE = 64;
const pixels = new Uint8ClampedArray(SIDE * SIDE * BYTES_PER_PIXEL).fill(255);
const image = {
  pixels,
  width: SIDE,
  height: SIDE
};
const request = {
  width: SIDE,
  height: SIDE,
  area: {
    x: 0,
    y: 0,
    width: SIDE,
    height: SIDE
  },
  formats: Object.values(Symbology)
};

test("the engine and the Symbology object name the same formats", () => {
  assert.deepEqual(native.supportedFormats(), Object.values(Symbology));
});

test("detectCodes refuses a size, a buffer or a format that is not valid", async () => {
  const refused = [
    { width: 0 },
    { height: 0 },
    { width: Number.NaN },
    { width: 1.5 },
    { width: native.MAX_EDGE + 1 },
    { height: SIDE * 10 },
    { pixels: pixels.subarray(4) },
    { formats: [] },
    { formats: ["aztec"] },
    { surprise: true }
  ];
  for (const change of refused) {
    // Spread from loose data, as a JavaScript caller could pass it
    const options = Object.assign({ ...image }, change);
    await assert.rejects(() => detectCodes(options), TypeError, JSON.stringify(Object.keys(change)));
  }
});

test("the engine refuses an invalid request by itself", () => {
  const bytes = new Uint8Array(pixels.buffer);
  const refused = [
    [{ width: 0 }, /image side/u],
    [{ height: native.MAX_EDGE + 1 }, /image side/u],
    [{ height: SIDE + 1 }, /bytes of RGBA/u],
    [{
 area: {
      ...request.area,
      x: 1
    } 
}, /part of the image/u],
    [{ formats: [] }, /formats list/u],
    [{ formats: ["aztec"] }, /aztec/u]
  ] as const;
  for (const [change, message] of refused) {
    const loose = Object.assign({ ...request }, change);
    assert.throws(() => native.detectCodes(bytes, loose), message);
  }
});

test("a region outside the image finds nothing", async () => {
  assert.deepEqual(
    await detectCodes({
      ...image,
      region: {
        x: SIDE,
        y: 0,
        width: 1,
        height: 1
      }
    }), []
  );
});
