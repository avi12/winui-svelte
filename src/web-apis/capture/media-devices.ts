import { MediaPermission } from "./media-access.ts";
import { windowsMediaDevicesBackend } from "./media-devices-source.ts";
import { CropTarget, ImageCapture } from "./screen-capture.ts";
import type { SpawnCameraWorker } from "#src/web-apis/camera/camera-worker.js";
import { MediaDevices } from "#src/web-apis/capture/media-devices/devices.js";
import { MediaDeviceInfo } from "#src/web-apis/capture/media-devices/settings.js";
import { MediaStream } from "#src/web-apis/capture/media-devices/stream.js";
import { MediaStreamTrack } from "#src/web-apis/capture/media-devices/track.js";
import { type MediaDevicesBackend, OverconstrainedError } from "#src/web-apis/capture/media-devices/types.js";
import { defineNavigatorProperty, defineProperty } from "#src/web-apis/install.js";
import { registerPermission } from "#src/web-apis/system/permissions.js";

export type { MediaTrackConstraints, MediaTrackConstraintSet, VideoMode } from "#src/web-apis/capture/media-constraints.js";
export type {
  MediaRecorderBackend,
  MediaRecorderExtras,
  MediaRecorderInstallOptions,
  MediaRecorderOptions,
  RecordingHandle,
  RecordingQuality,
  RecordingRequest,
  RecordingState
} from "#src/web-apis/capture/media-recorder.js";
export { BlobEvent, installMediaRecorder, MediaRecorder, MediaRecorderErrorEvent } from "#src/web-apis/capture/media-recorder.js";
export { CropTarget, ImageCapture } from "#src/web-apis/capture/screen-capture.js";
export type { PhotoSettings } from "#src/web-apis/capture/photo.js";
export type { CameraFrames } from "#src/web-apis/camera/camera-frames.js";
export { runCameraWorker } from "#src/web-apis/camera/camera-worker-job.js";
export type { CameraWorkerStart, SpawnCameraWorker } from "#src/web-apis/camera/camera-worker.js";
export type {
  CameraAxis,
  CameraAxisName,
  CameraControls,
  CameraPanel,
  CaptureDevice,
  CaptureThread,
  DisplayMediaExtras,
  DisplayMediaStreamOptions,
  DisplayRequest,
  DisplaySurface,
  MediaDeviceKind,
  MediaDevicesBackend,
  MediaStreamConstraintExtras,
  MediaStreamConstraints,
  OpenedCapture,
  OpenRequest,
  SharingMode,
} from "#src/web-apis/capture/media-devices/types.js";
export { CAMERA_AXES, OverconstrainedError } from "#src/web-apis/capture/media-devices/types.js";
export type { MediaTrackCapabilities, MediaTrackSettings } from "#src/web-apis/capture/media-devices/settings.js";
export { MediaDeviceInfo } from "#src/web-apis/capture/media-devices/settings.js";
export type { TrackInit } from "#src/web-apis/capture/media-devices/track.js";
export { MediaStreamTrack } from "#src/web-apis/capture/media-devices/track.js";
export { MediaStream } from "#src/web-apis/capture/media-devices/stream.js";
export { MediaDevices } from "#src/web-apis/capture/media-devices/devices.js";

/** What `installMediaDevices` takes. */
export interface MediaDevicesInstallOptions {
  /** Stands in for the Windows capture classes; the tests give one. */
  readonly backend?: MediaDevicesBackend;

  /**
   * How to start the thread `captureThread: "worker"` opens the camera on.
   * The library spawns its own; an app that bundles its code, so the
   * library's worker module is not beside it, starts a worker whose entry
   * calls `runCameraWorker`: `start => new Worker(entryUrl, start)`.
   */
  readonly spawnCameraWorker?: SpawnCameraWorker;
}

/**
 * Defines `navigator.mediaDevices`, `MediaStream`, `MediaStreamTrack`,
 * `MediaDeviceInfo` and `OverconstrainedError`, and answers the Permissions
 * API's `camera` and `microphone`. Nothing is defined until this is called;
 * call it on the thread the app's code runs on.
 *
 * @param options - Test stand-ins.
 * @returns The function that takes them away again.
 */
export function installMediaDevices(options: MediaDevicesInstallOptions = {}) {
  const backend = options.backend ?? windowsMediaDevicesBackend({ spawnCameraWorker: options.spawnCameraWorker });
  const uninstalls = [
    defineNavigatorProperty({
      name: "mediaDevices",
      value: new MediaDevices(backend)
    }),
    defineProperty({
      name: "MediaDevices",
      value: MediaDevices
    }),
    defineProperty({
      name: "MediaStream",
      value: MediaStream
    }),
    defineProperty({
      name: "MediaStreamTrack",
      value: MediaStreamTrack
    }),
    defineProperty({
      name: "MediaDeviceInfo",
      value: MediaDeviceInfo
    }),
    defineProperty({
      name: "ImageCapture",
      value: ImageCapture
    }),
    defineProperty({
      name: "CropTarget",
      value: CropTarget
    }),
    defineProperty({
      name: "OverconstrainedError",
      value: OverconstrainedError
    }),
    registerPermission({
      name: MediaPermission.CAMERA,
      provider: {
        state: () => backend.access(MediaPermission.CAMERA)
      }
    }),
    registerPermission({
      name: MediaPermission.MICROPHONE,
      provider: {
        state: () => backend.access(MediaPermission.MICROPHONE)
      }
    })
  ];
  return () => {
    for (const uninstall of uninstalls.reverse()) {
      uninstall();
    }
  };
}
