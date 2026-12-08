import { CursorCapture, MediaDeviceKind } from "./types.ts";
import { MediaKind } from "#src/web-apis/capture/media-devices/types.js";
import { parseMonitor } from "#src/capture/schema.js";
import { MediaPermission } from "#src/web-apis/capture/media-access.js";
import {
  blockingConstraint,
  type MediaTrackConstraints,
  nearestMode,
  supportedConstraints,
  type VideoMode
} from "#src/web-apis/capture/media-constraints.js";
import { inputKindOf, rankedDevicesOrNone, trackConstraintsOf } from "#src/web-apis/capture/media-devices/selection.js";
import { MediaDeviceInfo } from "#src/web-apis/capture/media-devices/settings.js";
import { MediaStream } from "#src/web-apis/capture/media-devices/stream.js";
import { type CaptureSource, MediaStreamTrack, notReadable } from "#src/web-apis/capture/media-devices/track.js";
import {
  type CaptureDevice,
  type DisplayMediaStreamOptions,
  type MediaDevicesBackend,
  type MediaStreamConstraints,
  type OpenRequest,
  OverconstrainedError
} from "#src/web-apis/capture/media-devices/types.js";
import { DisplayCapture, framesPerSecondOf } from "#src/web-apis/capture/screen-capture.js";
import { DomErrorName, domException } from "#src/web-apis/events/dom-exception.js";
import { HandlerEventTarget } from "#src/web-apis/events/event-handlers.js";
import { PermissionStateName as PermissionState } from "#src/web-apis/system/permissions.js";

/** The `navigator.mediaDevices` object. */
export class MediaDevices extends HandlerEventTarget {
  private readonly backend: MediaDevicesBackend;
  private stopWatching: (() => void) | undefined;
  private isCaptureOpened = false;

  /** Made by `installMediaDevices`. */
  constructor(backend: MediaDevicesBackend) {
    super();
    this.backend = backend;
  }

  get ondevicechange() {
    return this.getHandler("devicechange");
  }

  set ondevicechange(handler: EventListener | null) {
    this.setHandler({
      type: "devicechange",
      handler
    });
    this.watchChanges();
  }

  override addEventListener(
    type: string,
    callback: EventListenerOrEventListenerObject | null,
    options?: AddEventListenerOptions | boolean
  ) {
    super.addEventListener(type, callback, options);
    const isChange = type === "devicechange";
    if (isChange) {
      this.watchChanges();
    }
  }

  /** The inputs and outputs Windows has; labels and ids stay empty until the camera or microphone may be used. */
  async enumerateDevices() {
    const devices = await this.backend.devices();
    const infos: MediaDeviceInfo[] = [];
    for (const kind of [MediaDeviceKind.AUDIO_INPUT, MediaDeviceKind.AUDIO_OUTPUT, MediaDeviceKind.VIDEO_INPUT] as const) {
      const ofKind = devices.filter(device => device.kind === kind);
      const isRevealed = this.isRevealed(kind);
      const listed = isRevealed ? ofKind : ofKind.slice(0, 1);
      for (const device of listed) {
        infos.push(
          new MediaDeviceInfo({
            device,
            isRevealed
          })
        );
      }
    }

    return infos;
  }

  /** What `getUserMedia` honors: width, height, frame rate, facing mode and the ids. */
  getSupportedConstraints() {
    return supportedConstraints();
  }

  /**
   * Opens the camera and microphone the constraints describe.
   *
   * @throws {TypeError} When neither audio nor video is asked for.
   * @throws {DOMException} `NotAllowedError` when Windows' privacy switch is off, `NotFoundError` when there is
   *   no such device, `NotReadableError` when another app holds it.
   * @throws {OverconstrainedError} When no device or format meets the constraints.
   */
  async getUserMedia(constraints: MediaStreamConstraints = {}) {
    const isAudioWanted = Boolean(constraints.audio);
    const isVideoWanted = Boolean(constraints.video);
    const isNothingWanted = !isAudioWanted && !isVideoWanted;
    if (isNothingWanted) {
      throw new TypeError("Failed to execute 'getUserMedia' on 'MediaDevices': At least one of audio and video must be requested");
    }

    this.requireAccess({
      isAudioWanted,
      isVideoWanted
    });
    const devices = await this.backend.devices();
    const audio = isAudioWanted ? this.pickAudio({
      devices,
      constraints: trackConstraintsOf(constraints.audio)
    }) : undefined;
    const video = isVideoWanted ? await this.pickVideo({
      devices,
      constraints: trackConstraintsOf(constraints.video)
    }) : undefined;
    const capture = await this.open({
      audioDeviceId: audio?.id,
      videoDeviceId: video?.device.id,
      videoMode: video?.mode,
      sharingMode: constraints.sharingMode ?? "shared",
      profileId: trackConstraintsOf(constraints.video).profileId,
      captureThread: constraints.captureThread ?? "worker"
    });
    this.isCaptureOpened = true;
    const stream = new MediaStream();
    stream.mediaCapture = capture.native;
    const source: CaptureSource = {
      capture,
      surface: undefined,
      display: undefined,
      liveTracks: 0
    };
    const tracks: MediaStreamTrack[] = [];
    const hasAudio = audio !== undefined;
    if (hasAudio) {
      tracks.push(
        this.trackOf({
          kind: MediaKind.AUDIO,
          device: audio,
          source,
          modes: [],
          mode: undefined
        })
      );
    }

    const hasVideo = video !== undefined;
    if (hasVideo) {
      tracks.push(
        this.trackOf({
          kind: MediaKind.VIDEO,
          device: video.device,
          source,
          modes: video.modes,
          mode: video.mode
        })
      );
    }

    for (const track of tracks) {
      stream.addTrack(track);
    }

    capture.onFailed(() => {
      for (const track of tracks) {
        track.end();
      }
    });
    return stream;
  }

  /**
   * Asks the user which screen or window to share, or, with
   * `video.monitor` (an extra), opens that monitor with no picker. The track
   * delivers frames: `new ImageCapture(track).grabFrame()`; it crops with
   * `track.cropTo`, and `applyConstraints({ width, height, frameRate })`
   * limits the size of a frame and the rate.
   *
   * @throws {DOMException} `NotAllowedError` when the user cancels the picker.
   * @throws {TypeError} for a `video.monitor` that is not a rectangle or a display id.
   */
  async getDisplayMedia(options: DisplayMediaStreamOptions = {}) {
    const constraints = typeof options.video === "object" ? options.video : {};
    const hasMonitor = constraints.monitor !== undefined;
    const surface = await this.backend.pickDisplay({
      cursor: constraints.cursor === CursorCapture.NEVER ? CursorCapture.NEVER : options.cursor ?? CursorCapture.ALWAYS,
      monitor: hasMonitor ? parseMonitor(constraints.monitor) : undefined,
      targetFramesPerSecond: framesPerSecondOf(constraints)
    });
    const isCanceled = surface === undefined;
    if (isCanceled) {
      throw domException({
        name: DomErrorName.NOT_ALLOWED,
        message: "Permission denied"
      });
    }

    const stream = new MediaStream();
    stream.addTrack(
      new MediaStreamTrack({
        kind: MediaKind.VIDEO,
        label: surface.name,
        device: undefined,
        modes: [],
        mode: undefined,
        source: {
          capture: undefined,
          surface,
          display: surface.frames === undefined ? undefined : new DisplayCapture({
            source: surface.frames,
            constraints
          }),
          liveTracks: 0
        }
      })
    );
    return stream;
  }

  get [Symbol.toStringTag]() {
    return "MediaDevices";
  }

  private isRevealed(kind: MediaDeviceKind) {
    const permission = kind === MediaDeviceKind.VIDEO_INPUT ? MediaPermission.CAMERA : MediaPermission.MICROPHONE;
    return this.isCaptureOpened || this.backend.access(permission) === PermissionState.GRANTED;
  }

  private watchChanges() {
    const isWatching = this.stopWatching !== undefined;
    if (isWatching) {
      return;
    }

    this.stopWatching = this.backend.onDevicesChanged(() => {
      this.dispatchEvent(new Event("devicechange"));
    });
  }

  private requireAccess({ isAudioWanted, isVideoWanted }: {
    isAudioWanted: boolean;
    isVideoWanted: boolean;
  }) {
    const cameraState = this.backend.access(MediaPermission.CAMERA);
    const microphoneState = this.backend.access(MediaPermission.MICROPHONE);
    const isCameraDenied = isVideoWanted && cameraState === PermissionState.DENIED;
    const isMicrophoneDenied = isAudioWanted && microphoneState === PermissionState.DENIED;
    const isDenied = isCameraDenied || isMicrophoneDenied;
    if (isDenied) {
      throw domException({
        name: DomErrorName.NOT_ALLOWED,
        message: "Permission denied"
      });
    }
  }

  private pickAudio({ devices, constraints }: {
    devices: readonly CaptureDevice[];
    constraints: MediaTrackConstraints;
  }) {
    const inputs = devices.filter(device => device.kind === inputKindOf(MediaPermission.MICROPHONE));
    const [first] = rankedDevicesOrNone({
      devices: inputs,
      constraints
    });
    const isMissingFirst = first === undefined;
    if (isMissingFirst) {
      throw domException({
        name: DomErrorName.NOT_FOUND,
        message: "Requested device not found"
      });
    }

    return first;
  }

  private async pickVideo({ devices, constraints }: {
    devices: readonly CaptureDevice[];
    constraints: MediaTrackConstraints;
  }) {
    const cameras = devices.filter(device => device.kind === inputKindOf(MediaPermission.CAMERA));
    const candidates = rankedDevicesOrNone({
      devices: cameras,
      constraints
    });
    const hasCamera = candidates.length > 0;
    if (!hasCamera) {
      throw domException({
        name: DomErrorName.NOT_FOUND,
        message: "Requested device not found"
      });
    }

    let blocking = "width";
    for (const device of candidates) {
      const modes = await this.backend.videoModes(device.id);
      const mode = nearestMode({
        modes,
        constraints
      });
      const hasMode = mode !== undefined;
      if (hasMode) {
        return {
          device,
          mode,
          modes
        };
      }

      blocking = blockingConstraint({
        modes,
        constraints
      });
    }

    throw new OverconstrainedError(blocking, "The constraints cannot be met by any camera");
  }

  private async open(request: OpenRequest) {
    try {
      return await this.backend.open(request);
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error);
      const isDenied = /80070005|access is denied|denied/iu.test(message);
      if (isDenied) {
        throw domException({
          name: DomErrorName.NOT_ALLOWED,
          message: "Permission denied"
        });
      }

      throw notReadable(`Could not start the device: ${message}`);
    }
  }

  private trackOf({ kind, device, source, modes, mode }: {
    kind: MediaKind;
    device: CaptureDevice;
    source: CaptureSource;
    modes: readonly VideoMode[];
    mode: VideoMode | undefined;
  }) {
    return new MediaStreamTrack({
      kind,
      label: device.name,
      source,
      device,
      modes,
      mode
    });
  }
}
