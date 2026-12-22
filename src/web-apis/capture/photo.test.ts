import { devicesOf, fakeBackend, withDevices } from "#src/web-apis/capture/media-devices/test-support/fixtures.js";
import { fakeCodec } from "#src/web-apis/images/images/test-support/fixtures.js";
import assert from "node:assert/strict";
import { test } from "node:test";

// ImageCapture.takePhoto over a stand-in camera and codec: a JPEG by
// default, the extras type and quality passed on, the frame shrunk to fit
// imageWidth by imageHeight and never enlarged.

const { ImageCapture } = await import("#src/web-apis/capture/screen-capture.js");
const { installImageCodecs } = await import("#src/web-apis/images/images.js");

interface Camera {
  readonly capture: InstanceType<typeof ImageCapture>;
  readonly codec: ReturnType<typeof fakeCodec>;
}

async function withCamera(run: (camera: Camera) => Promise<void>) {
  const codec = fakeCodec();
  const uninstall = installImageCodecs({ codec: codec.codec });
  try {
    await withDevices({
      fake: fakeBackend(),
      async run() {
        const stream = await devicesOf().getUserMedia({ video: true });
        const [video] = stream.getVideoTracks();
        assert.ok(video);
        await run({
          capture: new ImageCapture(video),
          codec
        });
        video.stop();
      }
    });
  } finally {
    uninstall();
  }
}

test("takePhoto gives a JPEG of the frame at its own size by default", async () => {
  await withCamera(async ({ capture, codec }) => {
    const photo = await capture.takePhoto();
    assert.equal(photo.type, "image/jpeg");
    assert.deepEqual(codec.encoded, [
      {
        type: "image/jpeg",
        quality: undefined
      }
    ]);
    assert.deepEqual(codec.sizes, ["2x1"]);
  });
});

test("takePhoto fits imageWidth by imageHeight, never enlarges, and passes type and quality", async () => {
  await withCamera(async ({ capture, codec }) => {
    await capture.takePhoto({
      imageWidth: 1,
      quality: 0.7
    });
    await capture.takePhoto({
      imageWidth: 100,
      imageHeight: 100,
      type: "image/png"
    });
    assert.deepEqual(codec.sizes, ["1x1", "2x1"]);
    assert.deepEqual(codec.encoded.map(encoded => [encoded.type, encoded.quality]), [
      ["image/jpeg", 0.7],
      ["image/png", undefined]
    ]);
  });
});
