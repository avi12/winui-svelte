import assert from "node:assert/strict";
import { test } from "node:test";
import { readLatestFrame } from "./latest-frame.ts";

// The newest camera frame is copied out and both WinRT objects it holds are
// closed on every path, so the reader's small pool of frames never stalls.

function fakeReader({ hasFrame = true, hasBitmap = true }: {
  hasFrame?: boolean;
  hasBitmap?: boolean;
} = {}) {
  const closed: string[] = [];
  const bitmap = {
    name: "bitmap",
    close: () => closed.push("bitmap")
  };
  const reader = {
    tryAcquireLatestFrame() {
      if (!hasFrame) {
        return null;
      }

      const videoMediaFrame = { softwareBitmap: hasBitmap ? bitmap : null };
      return {
        videoMediaFrame,
        close: () => closed.push("reference")
      };
    }
  };
  return {
    reader,
    closed
  };
}

test("a frame is copied, then its bitmap and its reference are closed", () => {
  const fake = fakeReader();
  const copy = readLatestFrame({
    reader: fake.reader,
    copy: bitmap => `copy of ${bitmap.name}`
  });
  assert.equal(copy, "copy of bitmap");
  assert.deepEqual(fake.closed, ["bitmap", "reference"]);
});

test("no frame yet reads undefined and closes nothing", () => {
  const fake = fakeReader({ hasFrame: false });
  const copy = readLatestFrame({
    reader: fake.reader,
    copy: () => assert.fail("nothing to copy")
  });
  assert.equal(copy, undefined);
  assert.deepEqual(fake.closed, []);
});

test("a frame with no bitmap still closes its reference", () => {
  const fake = fakeReader({ hasBitmap: false });
  const copy = readLatestFrame({
    reader: fake.reader,
    copy: () => assert.fail("nothing to copy")
  });
  assert.equal(copy, undefined);
  assert.deepEqual(fake.closed, ["reference"]);
});

test("a copy that throws still closes the bitmap and the reference", () => {
  const fake = fakeReader();
  assert.throws(() => readLatestFrame({
    reader: fake.reader,
    copy() {
      throw new Error("convert failed");
    }
  }), /convert failed/u);
  assert.deepEqual(fake.closed, ["bitmap", "reference"]);
});
