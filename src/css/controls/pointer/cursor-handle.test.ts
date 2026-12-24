import { drawnCursor, fileCursor } from "./cursor-handle.ts";
import { magnifierPixels } from "./cursor-pixels.ts";
import { initWindowsAppSdk } from "#src/window/bootstrap/bootstrap.js";
import { roInitialize } from "@microsoft/dynwinrt";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";

// The cursors made from an HCURSOR: Windows loads and builds them with no
// window. Skipped where the Windows App SDK was not restored.

const SYSTEM_CURSOR = path.join(process.env["SystemRoot"] ?? "C:\\Windows", "Cursors", "aero_link.cur");
const ROOT = path.join(import.meta.dirname, "..", "..", "..", "..");
const IS_AVAILABLE = existsSync(SYSTEM_CURSOR) && existsSync(path.join(ROOT, ".winapp")) && existsSync(path.join(ROOT, "dist", "bindings", "lifetime.js"));
if (IS_AVAILABLE) {
  roInitialize();
  initWindowsAppSdk();
}

test("none, zoom-in and zoom-out are cursors of their own", { skip: !IS_AVAILABLE }, () => {
  for (const name of ["None", "ZoomIn", "ZoomOut"]) {
    assert.ok(drawnCursor(name) !== null, name);
  }

  assert.equal(drawnCursor("Arrow"), null, "a shape Windows has is not drawn");
});

test("a .cur file loads, with its own hot spot or another, and a missing one is null", { skip: !IS_AVAILABLE }, () => {
  assert.ok(
    fileCursor({
    file: SYSTEM_CURSOR,
    hotspot: null
  }) !== null
  );
  assert.ok(
    fileCursor({
    file: SYSTEM_CURSOR,
    hotspot: {
      x: 4,
      y: 4
    }
  }) !== null
  );
  assert.equal(
    fileCursor({
    file: "missing.cur",
    hotspot: null
  }), null
  );
});

function pixelOf({ bgra, size, x, y }: {
  bgra: Uint8Array;
  size: number;
  x: number;
  y: number;
}) {
  const iFirst = (y * size + x) * 4;
  return [bgra[iFirst], bgra[iFirst + 3]];
}

test("a magnifier has a sign in a white lens, and only a plus stands upright", () => {
  const size = 32;
  const [plus, minus] = [true, false].map(isPlus => magnifierPixels({
    size,
    isPlus
  }).bgra);
  assert.ok(plus !== undefined && minus !== undefined);
  assert.deepEqual(
    pixelOf({
    bgra: plus,
    size,
    x: 12,
    y: 9
  }), [0, 255], "the upright of the plus is black"
  );
  assert.deepEqual(
    pixelOf({
    bgra: minus,
    size,
    x: 12,
    y: 9
  }), [255, 255], "where the minus has the white of the lens"
  );
  assert.deepEqual(
    pixelOf({
    bgra: plus,
    size,
    x: 31,
    y: 0
  }), [0, 0], "a corner is clear"
  );
});
