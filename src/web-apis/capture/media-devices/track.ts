import { FacingMode } from "./types.ts";
import { CameraPanel, MediaKind, TrackState } from "#src/web-apis/capture/media-devices/types.js";
import {
  blockingConstraint,
  type MediaTrackConstraints,
  nearestMode,
  type VideoMode
} from "#src/web-apis/capture/media-constraints.js";
import {
  facingSettingsOf,
  type MediaTrackCapabilities,
  type MediaTrackSettings,
  sizeSettingsOf
} from "#src/web-apis/capture/media-devices/settings.js";
import {
  type CaptureDevice,
  type DisplaySurface,
  type OpenedCapture,
  OverconstrainedError
} from "#src/web-apis/capture/media-devices/types.js";
import { CropTarget, type DisplayCapture } from "#src/web-apis/capture/screen-capture.js";
import { DomErrorName, domException } from "#src/web-apis/events/dom-exception.js";
import { HandlerEventTarget } from "#src/web-apis/events/event-handlers.js";

/**
 * The NotReadableError DOMException.
 *
 */
export function notReadable(message: string) {
  return new DOMException(message, DomErrorName.NOT_READABLE);
}

/** What every track of one `getUserMedia` call shares. */
export interface CaptureSource {
  readonly capture: OpenedCapture | undefined;
  readonly surface: DisplaySurface | undefined;

  /** What a screen track adds: the crop, the limits and the frames. */
  readonly display: DisplayCapture | undefined;
  liveTracks: number;
}

/** What a `MediaStreamTrack` is made from. */
export interface TrackInit {
  readonly kind: MediaKind;
  readonly label: string;
  readonly source: CaptureSource;
  readonly device: CaptureDevice | undefined;
  readonly modes: readonly VideoMode[];
  readonly mode: VideoMode | undefined;
}

/** The standard `MediaStreamTrack`. */
export class MediaStreamTrack extends HandlerEventTarget {
  readonly kind: MediaKind;
  readonly id = crypto.randomUUID();
  readonly label: string;
  readonly muted = false;
  contentHint = "";
  private isEnabledNow = true;
  private state: TrackState = TrackState.LIVE;
  private currentConstraints: MediaTrackConstraints = {};
  private readonly source: CaptureSource;
  private readonly device: CaptureDevice | undefined;
  private readonly modes: readonly VideoMode[];
  private mode: VideoMode | undefined;

  /** Made by `getUserMedia`, `getDisplayMedia` and `clone`. */
  constructor(init: TrackInit) {
    super();
    this.kind = init.kind;
    this.label = init.label;
    this.source = init.source;
    this.device = init.device;
    this.modes = init.modes;
    this.mode = init.mode;
    this.source.liveTracks += 1;
  }

  get enabled() {
    return this.isEnabledNow;
  }

  set enabled(isEnabled: boolean) {
    this.isEnabledNow = Boolean(isEnabled);
    const isAudio = this.kind === MediaKind.AUDIO;
    if (isAudio) {
      this.source.capture?.setAudioMuted(!this.isEnabledNow);
    }
  }

  get readyState() {
    return this.state;
  }

  get onended() {
    return this.getHandler("ended");
  }

  set onended(handler: EventListener | null) {
    this.setHandler({
      type: "ended",
      handler
    });
  }

  get onmute() {
    return this.getHandler("mute");
  }

  set onmute(handler: EventListener | null) {
    this.setHandler({
      type: "mute",
      handler
    });
  }

  get onunmute() {
    return this.getHandler("unmute");
  }

  set onunmute(handler: EventListener | null) {
    this.setHandler({
      type: "unmute",
      handler
    });
  }

  /** The camera's settable axes (zoom, exposure, focus and more); WinUI-only, absent on audio and screens. */
  get camera() {
    return this.kind === MediaKind.VIDEO ? this.source.capture?.camera : undefined;
  }

  /** The screen or window a display track captures, as `GraphicsCaptureItem`; WinUI-only. */
  get captureItem() {
    return this.source.surface?.native;
  }

  /** What a screen track delivers frames through; WinUI-only, absent on a camera and a microphone. */
  get displayCapture() {
    return this.source.display;
  }

  /** What a camera track delivers frames through; WinUI-only, absent on a microphone and a screen. */
  get cameraFrames() {
    return this.kind === MediaKind.VIDEO ? this.source.capture?.frames : undefined;
  }

  /**
   * Region Capture: shows only the part of the screen the target names, from
   * the next frame on, or all of it again for `null`. Clones of a track share
   * the crop.
   *
   * @param target - A `CropTarget` (`CropTarget.fromRect` is the one that exists here), or null.
   * @throws {DOMException} `InvalidStateError` for a track that has ended;
   *     `NotSupportedError` for a track that is not a screen
   * @throws {TypeError} for anything that is not a `CropTarget` or null
   */
  cropTo(target: CropTarget | null) {
    const display = this.source.display;
    const isEnded = this.state !== TrackState.LIVE;
    if (isEnded) {
      return Promise.reject(
        domException({
          name: DomErrorName.INVALID_STATE,
          message: "The track has ended"
        })
      );
    }

    const isScreen = display !== undefined;
    if (!isScreen) {
      return Promise.reject(
        domException({
          name: DomErrorName.NOT_SUPPORTED,
          message: "Only a screen track can be cropped"
        })
      );
    }

    const isReset = target === null;
    const isTarget = target instanceof CropTarget;
    const isInvalid = !isReset && !isTarget;
    if (isInvalid) {
      return Promise.reject(new TypeError("cropTo takes a CropTarget or null"));
    }

    this.source.display?.cropTo(isTarget ? target.rectangle : null);
    return Promise.resolve();
  }

  /** What the track is now. */
  getSettings() {
    const { device, mode } = this;
    const { surface } = this.source;
    const base: MediaTrackSettings = {
      deviceId: device?.id ?? "",
      groupId: device?.groupId ?? ""
    };
    const isVideo = this.kind === MediaKind.VIDEO;
    if (!isVideo) {
      return base;
    }

    const shown = this.source.display?.settings;
    const size = shown ?? mode ?? surface;
    const settings: MediaTrackSettings = {
      ...base,
      ...(size === undefined ? {} : sizeSettingsOf(size)),
      ...(mode === undefined ? {} : { frameRate: mode.frameRate }),
      ...(shown === undefined ? {} : { frameRate: shown.frameRate }),
      ...(device === undefined ? {} : facingSettingsOf(device.panel)),
      ...(surface === undefined ? {} : {
        displaySurface: surface.surface,
        cursor: surface.cursor
      })
    };
    return settings;
  }

  /** What the device can be set to. */
  getCapabilities() {
    const { device, modes } = this;
    const base: MediaTrackCapabilities = {
      deviceId: device?.id ?? "",
      groupId: device?.groupId ?? ""
    };
    const isVideo = this.kind === MediaKind.VIDEO && modes.length > 0;
    if (!isVideo) {
      return base;
    }

    function range(key: "width" | "height" | "frameRate") {
      const values = modes.map(mode => mode[key]);
      return {
        min: Math.min(...values),
        max: Math.max(...values)
      };
    }
    const isFacingKnown = device?.panel !== "other";
    const capabilities: MediaTrackCapabilities = {
      ...base,
      width: range("width"),
      height: range("height"),
      frameRate: range("frameRate"),
      ...(isFacingKnown ? { facingMode: [device?.panel === CameraPanel.BACK ? FacingMode.ENVIRONMENT : FacingMode.USER] } : {})
    };
    return capabilities;
  }

  /** The constraints last applied. */
  getConstraints() {
    return this.currentConstraints;
  }

  /**
   * Changes the camera's format to the one nearest the constraints.
   *
   * @throws {OverconstrainedError} When no format meets them.
   */
  async applyConstraints(constraints: MediaTrackConstraints = {}) {
    this.source.display?.applyConstraints(constraints);
    const isVideo = this.kind === MediaKind.VIDEO && this.source.capture !== undefined;
    if (isVideo) {
      const mode = nearestMode({
        modes: this.modes,
        constraints
      });
      const isMissingMode = mode === undefined;
      if (isMissingMode) {
        throw new OverconstrainedError(blockingConstraint({
          modes: this.modes,
          constraints
        }), "The constraints cannot be met");
      }

      await this.source.capture?.setVideoMode(mode);
      this.mode = mode;
    }

    this.currentConstraints = constraints;
  }

  /** Ends the track; the device is released when none of its tracks is live. */
  stop() {
    const isLive = this.state === TrackState.LIVE;
    if (!isLive) {
      return;
    }

    this.state = TrackState.ENDED;
    this.source.liveTracks -= 1;
    const isLast = this.source.liveTracks === 0;
    if (isLast) {
      this.source.capture?.close();
      this.source.surface?.close();
    }
  }

  /** Another track of the same device. */
  clone() {
    const copy = new MediaStreamTrack({
      kind: this.kind,
      label: this.label,
      source: this.source,
      device: this.device,
      modes: this.modes,
      mode: this.mode
    });
    copy.enabled = this.isEnabledNow;
    return copy;
  }

  /** Called by the stream's capture when the device goes away. */
  end() {
    const isLive = this.state === TrackState.LIVE;
    if (isLive) {
      this.state = TrackState.ENDED;
      this.source.liveTracks -= 1;
      this.dispatchEvent(new Event("ended"));
    }
  }

  get [Symbol.toStringTag]() {
    return "MediaStreamTrack";
  }
}
