import assert from "node:assert/strict";

const { MediaDevices, installMediaDevices } = await import("#src/web-apis/capture/media-devices.js");

type Backend = NonNullable<Parameters<typeof installMediaDevices>[0]>["backend"];

type Request = Parameters<NonNullable<Backend>["open"]>[0];

type Access = "granted" | "denied" | "prompt";

type CaptureDevice = Awaited<ReturnType<NonNullable<Backend>["devices"]>>[number];

const FRONT = {
  id: "cam-front",
  name: "Front camera",
  groupId: "g1",
  kind: "videoinput",
  isDefault: true,
  panel: "front"
} as const;

const BACK = {
  id: "cam-back",
  name: "Back camera",
  groupId: "g2",
  kind: "videoinput",
  isDefault: false,
  panel: "back"
} as const;

export const MICROPHONE = {
  id: "mic-1",
  name: "Microphone",
  groupId: "g1",
  kind: "audioinput",
  isDefault: true,
  panel: "other"
} as const;

const SPEAKER = {
  id: "spk-1",
  name: "Speaker",
  groupId: "g3",
  kind: "audiooutput",
  isDefault: true,
  panel: "other"
} as const;

const MODES = [
  {
    width: 640,
    height: 480,
    frameRate: 30
  },
  {
    width: 1280,
    height: 720,
    frameRate: 30
  },
  {
    width: 1280,
    height: 720,
    frameRate: 60
  },
  {
    width: 1920,
    height: 1080,
    frameRate: 30
  }
] as const;

interface FakeOptions {
  readonly access?: Record<string, Access>;
  readonly devices?: readonly CaptureDevice[];
  readonly openError?: Error;
  readonly surface?: Awaited<ReturnType<NonNullable<Backend>["pickDisplay"]>>;
}

// Two pixels, red then blue, RGBA
export const CAMERA_FRAME = {
  width: 2,
  height: 1,
  pixels: new Uint8Array([255, 0, 0, 255, 0, 0, 255, 255])
};

/**
 *
 */
export function fakeBackend({
  access = {
    camera: "granted",
    microphone: "granted"
  },
  devices = [FRONT, BACK, MICROPHONE, SPEAKER],
  openError,
  surface
}: FakeOptions = {}) {
  const opens: Request[] = [];
  const calls: string[] = [];
  const watchers: (() => void)[] = [];
  const failures: (() => void)[] = [];
  const axis = {
    isSupported: true,
    min: 100,
    max: 800,
    step: 100,
    value: 100,
    isAuto: false,
    setValue: (value: number) => calls.push(`zoom ${value}`) > 0,
    setAuto: () => true
  };
  const backend = {
    access: permission => access[permission] ?? "prompt",
    devices: () => Promise.resolve(devices),
    onDevicesChanged(callback) {
      watchers.push(callback);
      return () => calls.push("unwatch");
    },
    videoModes: () => Promise.resolve(MODES),
    open(request) {
      opens.push(request);

      if (openError) {
        return Promise.reject(openError);
      }

      return Promise.resolve({
        native: undefined,
        // A camera's first read is empty, as Windows' is until the reader starts
        frames: request.videoDeviceId === undefined ? undefined : {
          readFrame() {
            calls.push("readFrame");
            const isFirst = calls.filter(call => call === "readFrame").length === 1;
            return Promise.resolve(isFirst ? undefined : CAMERA_FRAME);
          }
        },
        camera: {
          brightness: axis,
          contrast: axis,
          hue: axis,
          whiteBalance: axis,
          backlightCompensation: axis,
          pan: axis,
          tilt: axis,
          zoom: axis,
          roll: axis,
          exposure: axis,
          focus: axis
        },
        setVideoMode(mode) {
          calls.push(`mode ${mode.width}x${mode.height}@${mode.frameRate}`);
          return Promise.resolve();
        },
        setAudioMuted: isMuted => calls.push(`muted ${isMuted}`),
        onFailed(callback) {
          failures.push(callback);
          return () => undefined;
        },
        close: () => calls.push("close")
      });
    },
    pickDisplay: () => Promise.resolve(surface)
  } satisfies NonNullable<Backend>;
  return {
    backend,
    opens,
    calls,
    watchers,
    failures
  };
}

/**
 *
 */
export function devicesOf() {
  const mediaDevices: unknown = navigator.mediaDevices;
  assert.ok(mediaDevices instanceof MediaDevices);
  return mediaDevices;
}

/**
 *
 */
export async function withDevices({ fake, run }: {
  fake: ReturnType<typeof fakeBackend>;
  run: () => Promise<void>;
}) {
  const uninstall = installMediaDevices({ backend: fake.backend });
  try {
    await run();
  } finally {
    uninstall();
  }
}
