import { devicesOf, fakeBackend, MICROPHONE, withDevices } from "#src/web-apis/capture/media-devices/test-support/fixtures.js";
import assert from "node:assert/strict";
import { test } from "node:test";

const { MediaStreamTrack, OverconstrainedError, installMediaDevices } = await import("./media-devices.ts");

test("install defines the globals, uninstalling takes them away", () => {
  const uninstall = installMediaDevices({ backend: fakeBackend().backend });
  devicesOf();
  uninstall();
  assert.equal(navigator.mediaDevices, undefined);
});

test("enumerateDevices lists every input and output with labels once permitted", async () => {
  await withDevices({
    fake: fakeBackend(),
    async run() {
      const infos = await devicesOf().enumerateDevices();
      assert.deepEqual(infos.map(info => [info.kind, info.label]), [
        ["audioinput", "Microphone"],
        ["audiooutput", "Speaker"],
        ["videoinput", "Front camera"],
        ["videoinput", "Back camera"]
      ]);
      assert.deepEqual(infos[0]?.toJSON(), {
        deviceId: "mic-1",
        kind: "audioinput",
        label: "Microphone",
        groupId: "g1"
      });
    }
  });
});

test("without permission one blank entry per kind is listed", async () => {
  await withDevices({
    fake: fakeBackend({
      access: {
        camera: "prompt",
        microphone: "prompt"
      }
    }),
    async run() {
      const infos = await devicesOf().enumerateDevices();
      assert.deepEqual(infos.map(info => [info.kind, info.deviceId, info.label]), [
        ["audioinput", "", ""],
        ["audiooutput", "", ""],
        ["videoinput", "", ""]
      ]);
    }
  });
});

test("getUserMedia needs audio or video, and a denied switch is NotAllowedError", async () => {
  await withDevices({
    fake: fakeBackend({
      access: {
        camera: "denied",
        microphone: "granted"
      }
    }),
    async run() {
      await assert.rejects(devicesOf().getUserMedia({}), TypeError);
      await assert.rejects(
        devicesOf().getUserMedia({
          audio: false,
          video: false
        }), TypeError
      );
      await assert.rejects(devicesOf().getUserMedia({ video: true }), { name: "NotAllowedError" });
      const stream = await devicesOf().getUserMedia({ audio: true });
      assert.equal(stream.getAudioTracks().length, 1);
    }
  });
});

test("a missing kind of device is NotFoundError", async () => {
  await withDevices({
    fake: fakeBackend({ devices: [MICROPHONE] }),
    async run() {
      await assert.rejects(devicesOf().getUserMedia({ video: true }), { name: "NotFoundError" });
    }
  });
});

test("video and audio come from one capture: default camera, 640 by 480", async () => {
  const fake = fakeBackend();
  await withDevices({
    fake,
    async run() {
      const stream = await devicesOf().getUserMedia({
        audio: true,
        video: true
      });
      assert.equal(stream.active, true);
      assert.deepEqual(fake.opens, [{
        audioDeviceId: "mic-1",
        videoDeviceId: "cam-front",
        videoMode: {
          width: 640,
          height: 480,
          frameRate: 30
        },
        sharingMode: "shared",
        profileId: undefined,
        captureThread: "worker"
      }]);
      const [video] = stream.getVideoTracks();
      assert.equal(video?.label, "Front camera");
      assert.deepEqual(video?.getSettings(), {
        deviceId: "cam-front",
        groupId: "g1",
        width: 640,
        height: 480,
        aspectRatio: 640 / 480,
        frameRate: 30,
        facingMode: "user"
      });
      assert.deepEqual(video?.getCapabilities().width, {
        min: 640,
        max: 1920
      });
    }
  });
});

test("ideal sizes pick the nearest format, exact ones must match", async () => {
  const fake = fakeBackend();
  await withDevices({
    fake,
    async run() {
      await devicesOf().getUserMedia({
        video: {
          width: {
            ideal: 1300
          },
          height: 700,
          frameRate: {
            min: 50
          }
        }
      });
      assert.deepEqual(fake.opens[0]?.videoMode, {
        width: 1280,
        height: 720,
        frameRate: 60
      });
      await devicesOf().getUserMedia({
        video: {
          width: {
            exact: 1920
          },
          height: {
            exact: 1080
          }
        }
      });
      assert.deepEqual(fake.opens[1]?.videoMode, {
        width: 1920,
        height: 1080,
        frameRate: 30
      });
      await assert.rejects(
        devicesOf().getUserMedia({
          video: {
            width: {
              exact: 3840
            }
          }
        }), error => {
          assert.ok(error instanceof OverconstrainedError);
          assert.equal(error.name, "OverconstrainedError");
          assert.equal(error.constraint, "width");
          return true;
        }
      );
      await assert.rejects(
        devicesOf().getUserMedia({
          video: {
            frameRate: {
              min: 120
            }
          }
        }), { constraint: "frameRate" }
      );
    }
  });
});

test("deviceId and facingMode choose the camera", async () => {
  const fake = fakeBackend();
  await withDevices({
    fake,
    async run() {
      await devicesOf().getUserMedia({
        video: {
          facingMode: "environment"
        }
      });
      assert.equal(fake.opens[0]?.videoDeviceId, "cam-back");
      await devicesOf().getUserMedia({
        video: {
          facingMode: {
            exact: "user"
          }
        }
      });
      assert.equal(fake.opens[1]?.videoDeviceId, "cam-front");
      await devicesOf().getUserMedia({
        video: {
          deviceId: {
            exact: "cam-back"
          }
        }
      });
      assert.equal(fake.opens[2]?.videoDeviceId, "cam-back");
      await assert.rejects(
        devicesOf().getUserMedia({
          video: {
            deviceId: {
              exact: "nope"
            }
          }
        }), { constraint: "deviceId" }
      );
      await assert.rejects(
        devicesOf().getUserMedia({
          video: {
            facingMode: {
              exact: "left"
            }
          }
        }), { constraint: "facingMode" }
      );
      await assert.rejects(
        devicesOf().getUserMedia({
          audio: {
            deviceId: {
              exact: "nope"
            }
          }
        }), { constraint: "deviceId" }
      );
    }
  });
});

test("applyConstraints changes the format; stopping the last track releases the device", async () => {
  const fake = fakeBackend();
  await withDevices({
    fake,
    async run() {
      const stream = await devicesOf().getUserMedia({
        audio: true,
        video: true
      });
      const [video] = stream.getVideoTracks();
      const [audio] = stream.getAudioTracks();
      assert.ok(video && audio);
      await video.applyConstraints({
        width: 1280,
        height: 720
      });
      assert.equal(fake.calls.at(-1), "mode 1280x720@30");
      assert.equal(video.getSettings().width, 1280);
      await assert.rejects(
        video.applyConstraints({
          width: {
            exact: 5000
          }
        }), OverconstrainedError
      );
      const copy = video.clone();
      assert.ok(copy instanceof MediaStreamTrack);
      assert.notEqual(copy.id, video.id);
      video.stop();
      audio.stop();
      assert.equal(fake.calls.includes("close"), false);
      copy.stop();
      assert.equal(fake.calls.at(-1), "close");
      assert.equal(stream.active, false);
      assert.equal(video.readyState, "ended");
    }
  });
});

test("disabling an audio track mutes the microphone", async () => {
  const fake = fakeBackend();
  await withDevices({
    fake,
    async run() {
      const stream = await devicesOf().getUserMedia({ audio: true });
      const [audio] = stream.getAudioTracks();
      assert.ok(audio);
      audio.enabled = false;
      audio.enabled = true;
      assert.deepEqual(fake.calls, ["muted true", "muted false"]);
    }
  });
});

test("a device that fails ends its tracks with an ended event", async () => {
  const fake = fakeBackend();
  await withDevices({
    fake,
    async run() {
      const stream = await devicesOf().getUserMedia({ video: true });
      const [video] = stream.getVideoTracks();
      assert.ok(video);
      let count = 0;
      video.onended = () => {
        count += 1;
      };
      fake.failures[0]?.();
      assert.equal(count, 1);
      assert.equal(stream.active, false);
    }
  });
});

test("open errors: an access denial is NotAllowedError, any other NotReadableError", async () => {
  await withDevices({
    fake: fakeBackend({ openError: new Error("Access is denied. (0x80070005)") }),
    async run() {
      await assert.rejects(devicesOf().getUserMedia({ video: true }), { name: "NotAllowedError" });
    }
  });
  await withDevices({
    fake: fakeBackend({ openError: new Error("The device is in use (0xC00D3704)") }),
    async run() {
      await assert.rejects(devicesOf().getUserMedia({ video: true }), { name: "NotReadableError" });
    }
  });
});

test("devicechange watches lazily and fires when a device comes or goes", async () => {
  const fake = fakeBackend();
  await withDevices({
    fake,
    run() {
      assert.equal(fake.watchers.length, 0);
      let count = 0;
      devicesOf().addEventListener("devicechange", () => {
        count += 1;
      });
      devicesOf().ondevicechange = () => {
        count += 10;
      };
      assert.equal(fake.watchers.length, 1);
      fake.watchers[0]?.();
      assert.equal(count, 11);
      return Promise.resolve();
    }
  });
});
