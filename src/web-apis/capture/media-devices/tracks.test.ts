import { CAMERA_FRAME, devicesOf, fakeBackend, withDevices } from "#src/web-apis/capture/media-devices/test-support/fixtures.js";
import assert from "node:assert/strict";
import { test } from "node:test";

const { MediaStream } = await import("#src/web-apis/capture/media-devices.js");
const { ImageCapture } = await import("#src/web-apis/capture/screen-capture.js");
const { installPermissions } = await import("#src/web-apis/system/permissions.js");

test("getSupportedConstraints says what Windows can honor", async () => {
  await withDevices({
    fake: fakeBackend(),
    run() {
      const supported = devicesOf().getSupportedConstraints();
      assert.equal(supported.width, true);
      assert.equal(supported.facingMode, true);
      assert.equal(supported.aspectRatio, false);
      return Promise.resolve();
    }
  });
});

test("getDisplayMedia returns the picked surface, a canceled picker is NotAllowedError", async () => {
  const closed: string[] = [];
  await withDevices({
    fake: fakeBackend({
      surface: {
        name: "Notepad",
        width: 800,
        height: 600,
        surface: "window",
        native: {
          item: true
        },
        cursor: "never",
        close: () => closed.push("closed")
      }
    }),
    async run() {
      const stream = await devicesOf().getDisplayMedia({
        video: true,
        cursor: "never"
      });
      const [track] = stream.getVideoTracks();
      assert.equal(track?.label, "Notepad");
      assert.deepEqual(track?.getSettings(), {
        deviceId: "",
        groupId: "",
        width: 800,
        height: 600,
        aspectRatio: 800 / 600,
        displaySurface: "window",
        cursor: "never"
      });
      assert.deepEqual(track?.captureItem, { item: true });
      track?.stop();
      assert.deepEqual(closed, ["closed"]);
    }
  });
  await withDevices({
    fake: fakeBackend(),
    async run() {
      await assert.rejects(devicesOf().getDisplayMedia({ video: true }), { name: "NotAllowedError" });
    }
  });
});

test("the WinUI extras: sharing mode, camera axes and the MediaStream constructor", async () => {
  const fake = fakeBackend();
  await withDevices({
    fake,
    async run() {
      const stream = await devicesOf().getUserMedia({
        video: {
          profileId: "profile-1"
        },
        sharingMode: "exclusive"
      });
      assert.equal(fake.opens[0]?.sharingMode, "exclusive");
      assert.equal(fake.opens[0]?.profileId, "profile-1");
      const [video] = stream.getVideoTracks();
      assert.equal(video?.camera?.zoom.max, 800);
      assert.equal(video?.camera?.zoom.setValue(300), true);
      assert.equal(fake.calls.at(-1), "zoom 300");
      assert.ok(video);
      const mixed = new MediaStream([video]);
      assert.equal(mixed.getTracks().length, 1);
      assert.equal(mixed.getTrackById(video.id), video);
      const events: string[] = [];
      mixed.onremovetrack = () => events.push("removed");
      mixed.removeTrack(video);
      assert.deepEqual(events, ["removed"]);
    }
  });
});

test("the capture opens on a worker thread unless the caller asks for its own", async () => {
  const fake = fakeBackend();
  await withDevices({
    fake,
    async run() {
      await devicesOf().getUserMedia({ video: true });
      await devicesOf().getUserMedia({
        video: true,
        captureThread: "caller"
      });
      assert.deepEqual(fake.opens.map(request => request.captureThread), ["worker", "caller"]);
    }
  });
});

test("grabFrame on a camera track waits for the first frame and gives its pixels", async () => {
  const fake = fakeBackend();
  await withDevices({
    fake,
    async run() {
      const stream = await devicesOf().getUserMedia({ video: true });
      const [video] = stream.getVideoTracks();
      assert.ok(video);
      const bitmap = await new ImageCapture(video).grabFrame();
      assert.deepEqual([bitmap.width, bitmap.height], [CAMERA_FRAME.width, CAMERA_FRAME.height]);
      assert.equal(fake.calls.filter(call => call === "readFrame").length, 2);
      video.stop();
      await assert.rejects(new ImageCapture(video).grabFrame(), { name: "InvalidStateError" });
    }
  });
});

test("grabFrame on a microphone-only track is refused as not a video track", async () => {
  await withDevices({
    fake: fakeBackend(),
    async run() {
      const stream = await devicesOf().getUserMedia({ audio: true });
      const [audio] = stream.getAudioTracks();
      assert.ok(audio);
      assert.throws(() => new ImageCapture(audio), TypeError);
    }
  });
});

test("the Permissions API answers camera and microphone from the backend", async () => {
  const uninstallPermissions = installPermissions();
  await withDevices({
    fake: fakeBackend({
      access: {
        camera: "denied",
        microphone: "granted"
      }
    }),
    async run() {
      assert.equal((await navigator.permissions.query({ name: "camera" })).state, "denied");
      assert.equal((await navigator.permissions.query({ name: "microphone" })).state, "granted");
    }
  });
  uninstallPermissions();
});
