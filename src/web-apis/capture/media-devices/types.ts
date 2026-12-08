import type { FrameSource } from "#src/capture/frame.js";
import type { ResolvedMonitor } from "#src/capture/monitors.js";
import type { CameraFrames } from "#src/web-apis/camera/camera-frames.js";
import type { MediaPermission } from "#src/web-apis/capture/media-access.js";
import type { MediaTrackConstraints, VideoMode } from "#src/web-apis/capture/media-constraints.js";
import type { DisplayVideoConstraints } from "#src/web-apis/capture/screen-capture.js";
import { DomErrorName } from "#src/web-apis/events/dom-exception.js";
import type { PermissionStateName } from "#src/web-apis/system/permissions.js";
import type { MediaCapture } from "#winui/windows/media/capture/MediaCapture";

/** The values of `facingMode`. */
export const FacingMode = {
  USER: "user",
  ENVIRONMENT: "environment"
} as const;

/** The values of `facingMode`. */
export type FacingMode = (typeof FacingMode)[keyof typeof FacingMode];


/** The kinds of surface a screen capture shows. */
export const SurfaceKind = {
  MONITOR: "monitor",
  WINDOW: "window"
} as const;

/** The kinds of surface a screen capture shows. */
export type SurfaceKind = (typeof SurfaceKind)[keyof typeof SurfaceKind];


/** Whether a screen capture draws the mouse cursor. */
export const CursorCapture = {
  ALWAYS: "always",
  NEVER: "never"
} as const;

/** Whether a screen capture draws the mouse cursor. */
export type CursorCapture = (typeof CursorCapture)[keyof typeof CursorCapture];


/** The three values of `MediaDeviceInfo.kind`. */
export const MediaDeviceKind = {
  AUDIO_INPUT: "audioinput",
  AUDIO_OUTPUT: "audiooutput",
  VIDEO_INPUT: "videoinput"
} as const;

/** The three values of `MediaDeviceInfo.kind`. */
/** One of the values of `MediaDeviceKind`. */
export type MediaDeviceKind = (typeof MediaDeviceKind)[keyof typeof MediaDeviceKind];

/** The side of the device a camera faces from. */
export const CameraPanel = {
  FRONT: "front",
  BACK: "back",
  OTHER: "other"
} as const;

/** The side of the device a camera faces from. */
export type CameraPanel = typeof CameraPanel[keyof typeof CameraPanel];

/** What a media track carries. */
export const MediaKind = {
  AUDIO: "audio",
  VIDEO: "video"
} as const;

/** What a media track carries. */
export type MediaKind = typeof MediaKind[keyof typeof MediaKind];

/** Whether a track still delivers media. */
export const TrackState = {
  LIVE: "live",
  ENDED: "ended"
} as const;

/** Whether a track still delivers media. */
export type TrackState = typeof TrackState[keyof typeof TrackState];

/** What a device is, as the backend reports it. */
export interface CaptureDevice {
  readonly id: string;
  readonly name: string;
  readonly groupId: string;
  readonly kind: MediaDeviceKind;
  readonly isDefault: boolean;
  readonly panel: CameraPanel;
}

/** One axis of a camera that can be set: zoom, exposure, focus and the rest. */
export interface CameraAxis {
  /** Whether this camera has the axis at all. */
  readonly isSupported: boolean;
  readonly min: number;
  readonly max: number;
  readonly step: number;

  /** The value now; `undefined` when the camera does not say. */
  readonly value: number | undefined;

  /** Whether the camera sets the axis itself. */
  readonly isAuto: boolean | undefined;

  /** Sets the axis; false when the camera refuses. */
  setValue(value: number): boolean;

  /** Hands the axis to the camera or takes it back; false when it cannot. */
  setAuto(isAuto: boolean): boolean;
}

/** The axes of `VideoDeviceController`, by their WinUI names. */
export const CAMERA_AXES = [
  "brightness",
  "contrast",
  "hue",
  "whiteBalance",
  "backlightCompensation",
  "pan",
  "tilt",
  "zoom",
  "roll",
  "exposure",
  "focus"
] as const;

/** The name of one camera axis. */
export type CameraAxisName = (typeof CAMERA_AXES)[number];

/** The settable axes of a camera. */
export type CameraControls = Readonly<Record<CameraAxisName, CameraAxis>>;

/** A capture the backend opened, with the camera and microphone as one object. */
export interface OpenedCapture {
  /** The `MediaCapture` underneath; absent in a fake. */
  readonly native: MediaCapture | undefined;
  readonly camera: CameraControls | undefined;

  /** The camera's pictures, for `ImageCapture.grabFrame`; absent without a camera. */
  readonly frames: CameraFrames | undefined;
  setVideoMode(mode: VideoMode): Promise<void>;
  setAudioMuted(isMuted: boolean): void;
  onFailed(callback: () => void): () => void;
  close(): void;
}

/** What the backend is asked to open. */
export interface OpenRequest {
  readonly audioDeviceId: string | undefined;
  readonly videoDeviceId: string | undefined;
  readonly videoMode: VideoMode | undefined;
  readonly sharingMode: SharingMode;
  readonly profileId: string | undefined;
  readonly captureThread: CaptureThread;
}

/** The screen or window the user picked. */
export interface DisplaySurface {
  readonly name: string;
  readonly width: number;
  readonly height: number;
  readonly surface: typeof SurfaceKind.MONITOR | typeof SurfaceKind.WINDOW;

  /** The `GraphicsCaptureItem`; absent in a fake. */
  readonly native: unknown;
  readonly cursor: typeof CursorCapture.ALWAYS | typeof CursorCapture.NEVER;

  /** The surface's frames, for `ImageCapture` and `cropTo`; absent in a fake that has none. */
  readonly frames?: FrameSource;
  close(): void;
}

/** What the backend is asked to show a picker for. */
export interface DisplayRequest {
  readonly cursor: typeof CursorCapture.ALWAYS | typeof CursorCapture.NEVER;

  /** A monitor to open without the picker; the picker is shown when it is absent. */
  readonly monitor: ResolvedMonitor | undefined;

  /** The rate Windows is first asked to deliver frames at; the track's constraints change it later. */
  readonly targetFramesPerSecond: number;
}

/** What `navigator.mediaDevices` works with: Windows' capture classes in the app, a fake in the tests. */
export interface MediaDevicesBackend {
  access(permission: MediaPermission): PermissionStateName;
  devices(): Promise<readonly CaptureDevice[]>;
  onDevicesChanged(callback: () => void): () => void;
  videoModes(deviceId: string): Promise<readonly VideoMode[]>;
  open(request: OpenRequest): Promise<OpenedCapture>;
  pickDisplay(request: DisplayRequest): Promise<DisplaySurface | undefined>;
}

/** Whether other apps may use the camera while this one does; WinUI-only. */
export type SharingMode = "shared" | "exclusive";

/**
 * Which thread holds the `MediaCapture`; WinUI-only. Windows opens one only
 * in a multithreaded apartment, and WinUI's UI thread is a single-threaded
 * one, where opening fails.
 *
 * - `worker` (the default): a thread of its own, so it opens from any thread;
 *   the track gives frames, formats and mute, but not `camera` (the axes) or
 *   `MediaStream.mediaCapture`
 * - `caller`: the thread that calls `getUserMedia`, which must be a
 *   multithreaded one; everything, the axes and the `MediaCapture` included
 */
export type CaptureThread = "worker" | "caller";

/** What Windows adds to the standard `MediaStreamConstraints`; a browser ignores every member. */
export interface MediaStreamConstraintExtras {
  /** `exclusive` takes the device for this app alone; `shared` (the default) lets others read it. */
  readonly sharingMode?: SharingMode;

  /** Where the `MediaCapture` lives; `worker` by default. */
  readonly captureThread?: CaptureThread;
}

/** The standard `MediaStreamConstraints`, with the extras. */
export interface MediaStreamConstraints extends MediaStreamConstraintExtras {
  readonly audio?: boolean | MediaTrackConstraints;
  readonly video?: boolean | MediaTrackConstraints;
}

/** What Windows adds to `getDisplayMedia`'s options. */
export interface DisplayMediaExtras {
  /** Whether the mouse cursor is drawn; `always` by default. `video.cursor` is the standard way and wins. */
  readonly cursor?: typeof CursorCapture.ALWAYS | typeof CursorCapture.NEVER;
}

/**
 * The `getDisplayMedia` options, with the extras. `monitorTypeSurfaces`,
 * `selfBrowserSurface`, `surfaceSwitching`, `systemAudio` and
 * `preferCurrentTab` are read and ignored: the Windows picker cannot filter by
 * kind, and an app has no browser tab to share.
 */
export interface DisplayMediaStreamOptions extends DisplayMediaExtras {
  readonly video?: boolean | DisplayVideoConstraints;
  readonly audio?: boolean;
  readonly monitorTypeSurfaces?: "include" | "exclude";
  readonly selfBrowserSurface?: "include" | "exclude";
  readonly surfaceSwitching?: "include" | "exclude";
  readonly systemAudio?: "include" | "exclude";
  readonly preferCurrentTab?: boolean;
}

/** `OverconstrainedError`: no device or format meets the constraints. */
export class OverconstrainedError extends DOMException {
  readonly constraint: string;

  constructor(constraint: string, message = "") {
    super(message, DomErrorName.OVERCONSTRAINED);
    this.constraint = constraint;
  }
}
