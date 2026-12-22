import { roInitialize } from "@microsoft/dynwinrt";
import { ImageCapture, installMediaDevices, MediaDevices } from "#src/web-apis/capture/media-devices.js";
import { installImageCodecs } from "#src/web-apis/images/images.js";
import { initWindowsAppSdk } from "#src/window/bootstrap/bootstrap.js";
import assert from "node:assert/strict";
import { test } from "node:test";

// The one test that opens a real camera: enumerateDevices finds it,
// getUserMedia opens it on its worker, ImageCapture.takePhoto encodes its
// newest frame as a JPEG within a size box, and stopping the track closes it.
// It runs only where the owner agrees (WINUI_SVELTE_CAMERA=1) and a camera is
// listed; a virtual camera stands in as well as a real one.

const CONSENT_VARIABLE = "WINUI_SVELTE_CAMERA";
const MAX_EDGE = 1280;
const QUALITY = 0.7;
const JPEG_SIGNATURE = [0xff, 0xd8, 0xff];

initWindowsAppSdk();
roInitialize();

test("the default camera gives a JPEG photo within the size box, then closes", async context => {
  const isConsented = process.env[CONSENT_VARIABLE] === "1";
  if (!isConsented) {
    context.skip(`set ${CONSENT_VARIABLE}=1 to open a camera`);
    return;
  }

  const uninstallDevices = installMediaDevices();
  const uninstallCodecs = installImageCodecs();
  try {
    const mediaDevices: unknown = navigator.mediaDevices;
    assert.ok(mediaDevices instanceof MediaDevices);
    const infos = await mediaDevices.enumerateDevices();
    const cameras = infos.filter(info => info.kind === "videoinput");
    if (cameras.length === 0) {
      context.skip("no camera is listed");
      return;
    }

    context.diagnostic(`cameras: ${cameras.map(camera => camera.label).join(", ")}`);
    const stream = await mediaDevices.getUserMedia({ video: true });
    const [track] = stream.getVideoTracks();
    assert.ok(track);
    try {
      const photo = await new ImageCapture(track).takePhoto({
        imageWidth: MAX_EDGE,
        imageHeight: MAX_EDGE,
        quality: QUALITY
      });
      const bytes = new Uint8Array(await photo.arrayBuffer());
      assert.equal(photo.type, "image/jpeg");
      assert.deepEqual([...bytes.subarray(0, JPEG_SIGNATURE.length)], JPEG_SIGNATURE);
      const bitmap = await createImageBitmap(photo);
      assert.ok(Math.max(bitmap.width, bitmap.height) <= MAX_EDGE);
      context.diagnostic(`${track.label}: ${bitmap.width}x${bitmap.height}, ${bytes.length} bytes`);
      bitmap.close();
    } finally {
      track.stop();
    }

    assert.equal(track.readyState, "ended");
  } finally {
    uninstallCodecs();
    uninstallDevices();
  }
});
