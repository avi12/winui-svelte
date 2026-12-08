import type { DetectCodesOptions } from "#src/barcode/native.js";
import { detectCodes } from "#src/barcode/native.js";
import type { Image } from "#src/barcode/test-support/render.js";
import assert from "node:assert/strict";

/** Detects the codes in a drawn picture. */
export function detect(options: Image & Pick<DetectCodesOptions, "region" | "formats">) {
  return detectCodes(options);
}

/** The one code found, failing on any other count. */
export function only(codes: Awaited<ReturnType<typeof detectCodes>>) {
  assert.equal(codes.length, 1, JSON.stringify(codes.map(code => [code.format, code.text])));
  const [code] = codes;
  assert.ok(code);
  return code;
}

const DASH_SHADE = 70;
const PAGE_SHADE = 235;

/** The pixel of a busy background. */
export function clutter({ x, y }: {
  readonly x: number;
  readonly y: number;
}) {
  // Text-like background: a quiet bright page with dark dashes.
  const isDash = (x * 13 + y * 7) % 29 < 3 && y % 9 < 4;
  return isDash ? DASH_SHADE : PAGE_SHADE;
}
