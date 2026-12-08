import { bitmapOf, imageDataOf } from "./bitmaps.ts";
import { ImagingFeature, imagingStatus } from "./features.ts";
import { upscaleImage } from "./imaging.ts";
import { AiReason } from "#src/web-apis/built-in-ai/status.js";
import { ImageData } from "#src/win2d/context-2d/content/image-data.js";
import { roInitialize } from "@microsoft/dynwinrt";
import assert from "node:assert/strict";
import { test } from "node:test";

const IS_SKIPPED = process.platform !== "win32";

test("an image survives the trip through a bitmap", { skip: IS_SKIPPED }, () => {
  roInitialize();
  const image = new ImageData(new Uint8ClampedArray([10, 20, 30, 255, 40, 50, 60, 255]), 2);
  const bitmap = bitmapOf(image);
  assert.deepEqual(imageDataOf(bitmap), image);
  bitmap.close();
});

test("every feature answers a reason, and one that is not ready refuses", { skip: IS_SKIPPED }, async () => {
  roInitialize();
  const reasons: string[] = Object.values(AiReason);
  for (const feature of Object.values(ImagingFeature)) {
    assert.ok(reasons.includes(imagingStatus(feature)));
  }

  const isReady = imagingStatus(ImagingFeature.UPSCALE) === AiReason.READY;
  if (isReady) {
    return;
  }

  const pending = upscaleImage({
    image: new ImageData(1, 1),
    width: 2,
    height: 2
  });
  await assert.rejects(pending, { name: "NotSupportedError" });
});
