import { type CursorCapture, MediaKind, type SurfaceKind, TrackState } from "#src/web-apis/capture/media-devices/types.js";
import { DomErrorName, domException } from "#src/web-apis/events/dom-exception.js";
import { ImageBitmap } from "#src/web-apis/images/images.js";
import type { ConstrainNumber, MediaTrackConstraints } from "./media-constraints.ts";
import { boundsOf } from "./media-constraints.ts";
import type { MediaStreamTrack } from "./media-devices.ts";
import type { FrameSource } from "#src/capture/frame.js";
import type { MonitorChoice } from "#src/capture/monitors.js";
import type { Rectangle } from "#src/capture/region.js";
import { fitWithin, wholeOf } from "#src/capture/region.js";
import { clampedFramesPerSecond, parseRegion } from "#src/capture/schema.js";
import { ImageData } from "#src/win2d/context-2d/content/image-data.js";
import type { CameraFrames } from "#src/web-apis/camera/camera-frames.js";
import { encodePhoto, type PhotoSettings } from "./photo.ts";

// The Screen Capture, Region Capture and Image Capture parts of the web that a
// display track needs: `track.cropTo(CropTarget)`, `new ImageCapture(track)`
// and the constraints `width`, `height` and `frameRate` of a display track,
// over the frames of `src/capture`. There is no `VideoFrame` in the library, so
// `MediaStreamTrackProcessor` is not defined: an app takes frames with
// `grabFrame()`, when it wants one.

const DEFAULT_FRAMES_PER_SECOND = 60;
const FIRST_FRAME_TIMEOUT_MILLISECONDS = 3000;
const BYTES_PER_PIXEL = 4;

/** What Windows adds to the video constraints of `getDisplayMedia`; a browser ignores every member. */
export interface DisplayConstraintExtras {
  /**
   * A monitor to capture without the picker: its rectangle in physical pixels
   * (what `DisplayArea.outerBounds` and `displays()` report) or its display id
   * (`DisplayArea.displayId.value`).
   */
  readonly monitor?: MonitorChoice;
}

/** The video constraints of `getDisplayMedia`: the standard ones, with the extras. */
export interface DisplayVideoConstraints extends MediaTrackConstraints, DisplayConstraintExtras {
  readonly displaySurface?: typeof SurfaceKind.MONITOR | typeof SurfaceKind.WINDOW | "browser";
  readonly cursor?: typeof CursorCapture.ALWAYS | "motion" | typeof CursorCapture.NEVER;
}

function upperBoundOf(constraint: ConstrainNumber | undefined) {
  const bounds = boundsOf(constraint);
  return bounds.exact ?? bounds.max ?? bounds.ideal;
}

/**
 * The rate a display track's constraints ask for.
 *
 * @param constraints - The track constraints.
 * @returns The exact, maximum or ideal `frameRate`, from 1 to 240; 60 when none is given.
 */
export function framesPerSecondOf(constraints: MediaTrackConstraints) {
  return clampedFramesPerSecond(upperBoundOf(constraints.frameRate) ?? DEFAULT_FRAMES_PER_SECOND);
}

// Resolves when the promise does, or after the time, whichever is first.
async function settledWithin({ promise, milliseconds }: {
  promise: Promise<void>;
  milliseconds: number;
}) {
  const late = Promise.withResolvers<void>();
  const timer = setTimeout(late.resolve, milliseconds);
  try {
    await Promise.race([promise, late.promise]);
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Region Capture's `CropTarget`: what `track.cropTo` takes. The standard makes
 * one from an element (`CropTarget.fromElement`), which has no counterpart
 * here; `CropTarget.fromRect` is the extra, for a rectangle of the captured
 * monitor.
 */
export class CropTarget {
  /** The rectangle in the surface's own physical pixels, from its top left; WinUI-only. */
  readonly rectangle: Rectangle;

  private constructor(rectangle: Rectangle) {
    this.rectangle = rectangle;
  }

  /**
   * A target for a rectangle of the captured monitor, in its own physical
   * pixels from its top left. It is not clipped to the monitor: a part that
   * lies outside is black, and the frame keeps the rectangle's size. Extra.
   *
   * @param rectangle - `x`, `y`, `width` and `height`, whole pixels, width and height above 0.
   * @returns The target; `track.cropTo(target)` applies it.
   * @throws {TypeError} when it is not such a rectangle
   */
  static fromRect(rectangle: Rectangle) {
    return new CropTarget(parseRegion(rectangle));
  }

  get [Symbol.toStringTag]() {
    return "CropTarget";
  }
}

/** What `DisplayCapture` is made from. */
export interface DisplayCaptureInit {
  readonly source: FrameSource;
  readonly constraints: MediaTrackConstraints;
}

/**
 * What a display track does on top of its surface: the crop, the size and rate
 * limits, and a frame when one is asked for. It is the same object for a track
 * and its clones.
 */
export class DisplayCapture {
  private readonly source: FrameSource;
  private region: Rectangle | null = null;
  private widthLimit: number | undefined = undefined;
  private heightLimit: number | undefined = undefined;
  private frameRate = DEFAULT_FRAMES_PER_SECOND;

  /** Made by `getDisplayMedia`. */
  constructor({ source, constraints }: DisplayCaptureInit) {
    this.source = source;
    this.applyConstraints(constraints);
  }

  /** What the track is now: the size of its frames and the rate it was asked for. */
  get settings() {
    const size = this.outputSize();
    return {
      width: size.width,
      height: size.height,
      frameRate: this.frameRate
    };
  }

  /**
   * Shows only a rectangle of the surface, from the next frame on, or all of
   * it again for `null`.
   *
   * @param rectangle - The rectangle in the surface's physical pixels, or null.
   */
  cropTo(rectangle: Rectangle | null) {
    this.region = rectangle;
  }

  /**
   * Sets the largest a frame may be (`width` and `height`, an exact, maximum
   * or ideal; the picture shrinks to fit and keeps its proportions, never
   * enlarges) and the rate (`frameRate`, up to 240). A constraint left out is
   * no limit, as `applyConstraints` replaces the last ones.
   *
   * @param constraints - The track constraints.
   */
  applyConstraints(constraints: MediaTrackConstraints) {
    this.widthLimit = upperBoundOf(constraints.width);
    this.heightLimit = upperBoundOf(constraints.height);
    this.frameRate = framesPerSecondOf(constraints);
    this.source.setTargetFramesPerSecond(this.frameRate);
  }

  /**
   * The newest picture of the surface, cropped and shrunk on the GPU. It waits
   * for Windows' first frame; after that it answers at once, with the picture
   * as it last changed.
   *
   * @returns An `ImageBitmap` of the frame.
   * @throws {DOMException} `InvalidStateError` when Windows delivers no frame in time.
   */
  async grabFrame() {
    let frame = this.readFrame();
    const isWaiting = frame === undefined;
    if (isWaiting) {
      await settledWithin({
        promise: this.source.whenFirstFrame(),
        milliseconds: FIRST_FRAME_TIMEOUT_MILLISECONDS
      });
      frame = this.readFrame();
    }

    if (frame === undefined) {
      throw domException({
        name: DomErrorName.INVALID_STATE,
        message: "Windows delivered no frame of the screen"
      });
    }

    const length = frame.width * frame.height * BYTES_PER_PIXEL;
    const pixels = new Uint8ClampedArray(frame.pixels.buffer, frame.pixels.byteOffset, length);
    return new ImageBitmap(new ImageData(pixels, frame.width));
  }

  private readFrame() {
    return this.source.readFrame({
      region: this.region,
      size: this.outputSize()
    });
  }

  private outputSize() {
    return fitWithin({
      size: this.region ?? wholeOf(this.source.surfaceSize()),
      limits: {
        width: this.widthLimit,
        height: this.heightLimit
      }
    });
  }
}

// A camera's first frame comes a moment after it starts; until then each read
// comes back empty, and is asked again this often
const CAMERA_POLL_MILLISECONDS = 30;

async function cameraBitmapOf(frames: CameraFrames) {
  const deadline = performance.now() + FIRST_FRAME_TIMEOUT_MILLISECONDS;
  let frame = await frames.readFrame();
  while (frame === undefined) {
    const isLate = performance.now() > deadline;
    if (isLate) {
      throw domException({
        name: DomErrorName.INVALID_STATE,
        message: "Windows delivered no frame of the camera"
      });
    }

    await new Promise<void>(resolve => {
      setTimeout(resolve, CAMERA_POLL_MILLISECONDS);
    });
    frame = await frames.readFrame();
  }

  const pixels = new Uint8ClampedArray(frame.pixels.buffer, frame.pixels.byteOffset, frame.pixels.byteLength);
  return new ImageBitmap(new ImageData(pixels, frame.width));
}

/**
 * The standard `ImageCapture`, for a display or camera track: `grabFrame()`
 * gives the track's picture now, as an `ImageBitmap`; `takePhoto()` gives it
 * as an image file. `getPhotoCapabilities` and `getPhotoSettings` are not here.
 */
export class ImageCapture {
  readonly track: MediaStreamTrack;

  /**
   * Makes the capture of a track.
   *
   * @param track - A live video track.
   * @throws {TypeError} when it is not a video track
   */
  constructor(track: MediaStreamTrack) {
    const isVideo = track.kind === MediaKind.VIDEO;
    if (!isVideo) {
      throw new TypeError("ImageCapture takes a video track");
    }

    this.track = track;
  }

  /**
   * One frame of the track.
   *
   * @returns An `ImageBitmap`; close it when done.
   * @throws {DOMException} `InvalidStateError` for a track that has ended,
   *     or when Windows delivers no frame in time; `NotSupportedError` for a
   *     track that is neither a screen nor a camera
   */
  grabFrame() {
    const isEnded = this.track.readyState !== TrackState.LIVE;
    if (isEnded) {
      return Promise.reject(
        domException({
          name: DomErrorName.INVALID_STATE,
          message: "The track has ended"
        })
      );
    }

    const { displayCapture, cameraFrames } = this.track;
    if (displayCapture !== undefined) {
      return displayCapture.grabFrame();
    }

    if (cameraFrames !== undefined) {
      return cameraBitmapOf(cameraFrames);
    }

    return Promise.reject(
      domException({
        name: DomErrorName.NOT_SUPPORTED,
        message: "Only the frames of a screen or a camera track are delivered"
      })
    );
  }

  /**
   * The track's picture now, as an image file: a JPEG by default, shrunk to
   * fit `imageWidth` by `imageHeight`. The frame it is made from is freed
   * whether the encode succeeds or not.
   *
   * @param settings - The size box, and the extras `type` and `quality`.
   * @returns The photo.
   * @throws {DOMException} As `grabFrame` does.
   */
  async takePhoto(settings: PhotoSettings = {}) {
    const bitmap = await this.grabFrame();
    try {
      return await encodePhoto({
        bitmap,
        settings
      });
    } finally {
      bitmap.close();
    }
  }

  get [Symbol.toStringTag]() {
    return "ImageCapture";
  }
}
