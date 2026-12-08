import { CameraPanel, CursorCapture, MediaDeviceKind, SurfaceKind } from "#src/web-apis/capture/media-devices/types.js";
import { windowsMediaAccess } from "./media-access.ts";
import type { VideoMode } from "./media-constraints.ts";
import type {
  CaptureDevice,
  DisplayRequest,
  DisplaySurface,
  MediaDevicesBackend,
  OpenRequest
} from "./media-devices.ts";
import { openFrameSource } from "#src/capture/frame-source.js";
import { monitorItemOf } from "#src/capture/monitors.js";
import { DeviceClass, DeviceInformation } from "#src/devices/bindings.js";
import { deviceChanges } from "#src/devices/discovery/device-changes.js";
import { resolvedQuery } from "#src/devices/discovery/device-query.js";
import { openCaptureOnWorker, spawnCameraWorker } from "#src/web-apis/camera/camera-worker.js";
import type { SpawnCameraWorker } from "#src/web-apis/camera/camera-worker.js";
import { openCaptureHere } from "#src/web-apis/camera/open-capture.js";
import { GraphicsCapturePicker } from "#winui/windows/graphics/capture/GraphicsCapturePicker";
import { MediaCapture } from "#winui/windows/media/capture/MediaCapture";

const CONTAINER_ID = "System.Devices.ContainerId";
const PANEL_FRONT = 1;
const PANEL_BACK = 2;
const FALLBACK_MODE = {
  width: 640,
  height: 480,
  frameRate: 30
} satisfies VideoMode;
const MONITOR_NAME_PATTERN = /display|monitor/iu;

const deviceClasses = {
  audioinput: DeviceClass.AudioCapture,
  audiooutput: DeviceClass.AudioRender,
  videoinput: DeviceClass.VideoCapture
} satisfies Record<MediaDeviceKind, DeviceClass>;

const KINDS = [MediaDeviceKind.AUDIO_INPUT, MediaDeviceKind.AUDIO_OUTPUT, MediaDeviceKind.VIDEO_INPUT] as const;

function panelOf(panel: number | undefined) {
  const isFront = panel === PANEL_FRONT;
  if (isFront) {
    return CameraPanel.FRONT;
  }

  const isBack = panel === PANEL_BACK;
  return isBack ? CameraPanel.BACK : CameraPanel.OTHER;
}

async function devicesOfKind(kind: MediaDeviceKind) {
  const query = resolvedQuery({
    deviceClass: deviceClasses[kind],
    requestedProperties: [CONTAINER_ID]
  });
  const found = await DeviceInformation.findAllAsync(query.selector, [...query.requestedProperties], query.kind);
  return [...found].map(information => ({
    id: information.id,
    name: information.name,
    groupId: String(information.properties?.get(CONTAINER_ID) ?? information.id),
    kind,
    isDefault: information.isDefault,
    panel: panelOf(information.enclosureLocation?.panel)
  } satisfies CaptureDevice));
}

async function modesOf(deviceId: string) {
  const profiles = [...(MediaCapture.findAllVideoProfiles(deviceId) ?? [])];
  const modes: VideoMode[] = [];
  for (const profile of profiles) {
    for (const description of profile.supportedPreviewMediaDescription ?? []) {
      const { width, height, frameRate } = description;
      const isKnown = modes.some(mode => {
        const isSameSize = mode.width === width && mode.height === height;
        return isSameSize && mode.frameRate === frameRate;
      });
      if (!isKnown) {
        modes.push({
          width,
          height,
          frameRate
        });
      }
    }
  }

  return modes.length > 0 ? modes : [FALLBACK_MODE];
}

async function itemOf(request: DisplayRequest) {
  const { monitor } = request;
  const isKnown = monitor !== undefined;
  if (isKnown) {
    return monitorItemOf(monitor);
  }

  return new GraphicsCapturePicker().pickSingleItemAsync();
}

async function pickDisplay(request: DisplayRequest) {
  const item = await itemOf(request);
  const isCanceled = item == null;
  if (isCanceled) {
    return undefined;
  }

  const isMonitor = request.monitor !== undefined || MONITOR_NAME_PATTERN.test(item.displayName);
  const frames = openFrameSource({
    item,
    targetFramesPerSecond: request.targetFramesPerSecond,
    isCursorCaptured: request.cursor === CursorCapture.ALWAYS
  });
  const surface = {
    name: item.displayName,
    width: item.size.width,
    height: item.size.height,
    surface: isMonitor ? SurfaceKind.MONITOR : SurfaceKind.WINDOW,
    native: item,
    cursor: request.cursor,
    frames,
    close() {
      frames.close();
    }
  } satisfies DisplaySurface;
  return surface;
}

/**
 * The backend over Windows' capture classes. Devices come from
 * `DeviceInformation`, formats from the camera's capture profiles (no camera
 * is started to list them), a stream from one `MediaCapture` for the camera
 * and the microphone together, and the privacy switches from
 * `DeviceAccessInformation`. A camera without capture profiles reports one
 * format, 640 by 480 at 30 frames a second. `MediaCapture` raises its
 * events on a thread of its own; where the bindings do not deliver one, a
 * track does not hear that its device went away. The `MediaCapture` lives on
 * the thread the request's `captureThread` names.
 *
 * @param options - `spawnCameraWorker`: how to start a camera worker; the library's own by default.
 * @returns The backend.
 */
export function windowsMediaDevicesBackend({ spawnCameraWorker: spawn = spawnCameraWorker }: {
  readonly spawnCameraWorker?: SpawnCameraWorker | undefined;
} = {}) {
  function open(request: OpenRequest) {
    const isOnWorker = request.captureThread === "worker";
    return isOnWorker ? openCaptureOnWorker({
      request,
      spawn
    }) : openCaptureHere(request);
  }

  const backend = {
    access: windowsMediaAccess,
    async devices() {
      const lists = await Promise.all(KINDS.map(kind => devicesOfKind(kind)));
      return lists.flat();
    },
    onDevicesChanged(callback) {
      const unsubscribes = KINDS.map(kind => deviceChanges({ deviceClass: deviceClasses[kind] })(callback));
      return () => {
        for (const unsubscribe of unsubscribes) {
          unsubscribe();
        }
      };
    },
    videoModes: modesOf,
    open,
    pickDisplay
  } satisfies MediaDevicesBackend;
  return backend;
}
