import { openCameraFrames } from "./camera-frames.ts";
import type { VideoMode } from "#src/web-apis/capture/media-constraints.js";
import type { CameraAxis, CameraControls, OpenedCapture, OpenRequest } from "#src/web-apis/capture/media-devices.js";
import { MediaCapture } from "#winui/windows/media/capture/MediaCapture";
import { MediaCaptureInitializationSettings } from "#winui/windows/media/capture/MediaCaptureInitializationSettings";
import { MediaCaptureMemoryPreference } from "#winui/windows/media/capture/MediaCaptureMemoryPreference";
import { MediaCaptureSharingMode } from "#winui/windows/media/capture/MediaCaptureSharingMode";
import { MediaStreamType } from "#winui/windows/media/capture/MediaStreamType";
import { StreamingCaptureMode } from "#winui/windows/media/capture/StreamingCaptureMode";
import type { MediaDeviceControl } from "#winui/windows/media/devices/MediaDeviceControl";

// How `getUserMedia` opens Windows' `MediaCapture` on the thread that calls
// it. Only a multithreaded apartment can: on WinUI's UI thread (a
// single-threaded one) `initializeAsync` fails with 0x8001010E, which is why
// `captureThread: "worker"` runs this same code on a thread of its own.

function axisOf(control: MediaDeviceControl) {
  const { supported: isSupported, min, max, step } = control.capabilities;
  const axis = {
    isSupported,
    min,
    max,
    step,
    get value() {
      const [value, isRead] = control.tryGetValue();
      return isRead ? value : undefined;
    },
    get isAuto() {
      const [isAuto, isRead] = control.tryGetAuto();
      return isRead ? isAuto : undefined;
    },
    setValue: (value: number) => control.trySetValue(value),
    setAuto: (isAuto: boolean) => control.trySetAuto(isAuto)
  } satisfies CameraAxis;
  return axis;
}

function camerasOf(capture: MediaCapture) {
  const controller = capture.videoDeviceController;
  return {
    brightness: axisOf(controller.brightness),
    contrast: axisOf(controller.contrast),
    hue: axisOf(controller.hue),
    whiteBalance: axisOf(controller.whiteBalance),
    backlightCompensation: axisOf(controller.backlightCompensation),
    pan: axisOf(controller.pan),
    tilt: axisOf(controller.tilt),
    zoom: axisOf(controller.zoom),
    roll: axisOf(controller.roll),
    exposure: axisOf(controller.exposure),
    focus: axisOf(controller.focus)
  } satisfies CameraControls;
}

function captureModeOf(request: OpenRequest) {
  const hasAudio = request.audioDeviceId !== undefined;
  const hasVideo = request.videoDeviceId !== undefined;
  const hasBoth = hasAudio && hasVideo;
  if (hasBoth) {
    return StreamingCaptureMode.AudioAndVideo;
  }

  return hasAudio ? StreamingCaptureMode.Audio : StreamingCaptureMode.Video;
}

function settingsOf(request: OpenRequest) {
  const settings = new MediaCaptureInitializationSettings();
  settings.streamingCaptureMode = captureModeOf(request);

  const hasAudioDeviceId = request.audioDeviceId !== undefined;
  if (hasAudioDeviceId) {
    settings.audioDeviceId = request.audioDeviceId;
  }

  const hasVideoDeviceId = request.videoDeviceId !== undefined;
  if (hasVideoDeviceId) {
    settings.videoDeviceId = request.videoDeviceId;
    // The frames `ImageCapture.grabFrame` reads must be in memory the CPU sees
    settings.memoryPreference = MediaCaptureMemoryPreference.Cpu;
  }

  const isExclusive = request.sharingMode === "exclusive";
  const sharingModes = MediaCaptureSharingMode;
  settings.sharingMode = isExclusive ? sharingModes.ExclusiveControl : sharingModes.SharedReadOnly;
  return settings;
}

function profileOf(request: OpenRequest) {
  const { videoDeviceId, profileId } = request;
  const hasProfile = videoDeviceId !== undefined && profileId !== undefined;
  if (!hasProfile) {
    return undefined;
  }

  return [...(MediaCapture.findAllVideoProfiles(videoDeviceId) ?? [])].find(profile => profile.id === profileId);
}

interface SizedProperties {
  readonly width: number;
  readonly height: number;
  readonly frameRate: {
    readonly numerator: number;
    readonly denominator: number;
  };
}

function isSized(value: unknown): value is SizedProperties {
  return typeof value === "object" && value !== null && "width" in value && "height" in value && "frameRate" in value;
}

async function applyMode({ capture, mode }: {
  capture: MediaCapture;
  mode: VideoMode;
}) {
  const controller = capture.videoDeviceController;
  const available = [...(controller.getAvailableMediaStreamProperties(MediaStreamType.VideoPreview) ?? [])];
  const match = available.find(properties => isSized(properties)
    && properties.width === mode.width
    && properties.height === mode.height
    && Math.abs(properties.frameRate.numerator / properties.frameRate.denominator - mode.frameRate) < 1);
  const hasMatch = match !== undefined;
  if (hasMatch) {
    await controller.setMediaStreamPropertiesAsync(MediaStreamType.VideoPreview, match);
  }
}

/**
 * Opens the camera and microphone a request names, on the calling thread,
 * which must be in the multithreaded apartment.
 *
 * @param request - The devices, format and sharing.
 * @returns The opened capture, with the `MediaCapture`, the camera's axes and its frames.
 */
export async function openCaptureHere(request: OpenRequest) {
  const capture = new MediaCapture();
  const settings = settingsOf(request);
  const profile = profileOf(request);
  const hasProfile = profile !== undefined;
  if (hasProfile) {
    settings.videoProfile = profile;
  }

  await capture.initializeAsync(settings);
  const { videoMode, videoDeviceId } = request;
  const hasVideoMode = videoMode !== undefined;
  if (hasVideoMode) {
    await applyMode({
      capture,
      mode: videoMode
    });
  }

  const frames = videoDeviceId === undefined ? undefined : openCameraFrames({
    capture,
    deviceId: videoDeviceId
  });
  const opened = {
    native: capture,
    camera: videoDeviceId === undefined ? undefined : camerasOf(capture),
    frames,
    setVideoMode: (mode: VideoMode) => applyMode({
      capture,
      mode
    }),
    setAudioMuted(isMuted: boolean) {
      capture.audioDeviceController.muted = isMuted;
    },
    onFailed: (callback: () => void) => capture.onFailed(() => {
      callback();
    }),
    close() {
      // The reader stops before the capture it reads from closes
      void (frames?.close() ?? Promise.resolve()).finally(() => {
        capture.close();
      });
    }
  } satisfies OpenedCapture;
  return opened;
}
