import type { CaptureFrame, FrameRequest, FrameSource } from "./frame.ts";
import { openMonitorSource } from "./monitor-source.ts";
import type { GrabbedFrame } from "./monitor-source.ts";
import { createRegionRenderer } from "./region-renderer.ts";
import { capturePlan, wholeOf } from "./region.ts";
import { startTick } from "./tick.ts";
import { CanvasDevice } from "#winui/microsoft/graphics/canvas/CanvasDevice";
import { CanvasImageInterpolation } from "#winui/microsoft/graphics/canvas/CanvasImageInterpolation";
import type { GraphicsCaptureItem } from "#winui/windows/graphics/capture/GraphicsCaptureItem";

const KEEP_ALIVE_MILLISECONDS = 1000;

const DRAIN_OVERSAMPLING = 2;

/** What `openFrameSource` is given. */
export interface FrameSourceOptions {
  /** The monitor or window to capture. */
  readonly item: GraphicsCaptureItem;
  readonly targetFramesPerSecond: number;
  readonly isCursorCaptured: boolean;

  /** Draws on Windows' software renderer (WARP) instead of the GPU, as on a machine with none. */
  readonly isSoftwareRenderer?: boolean;
}

/** How many frames a source has seen since it opened. */
export interface FrameCounts {
  /** Frames Windows delivered, the dropped ones included. */
  readonly delivered: number;

  /** Frames taken as the newest, which is what a preview drawn on each tick shows. */
  readonly taken: number;
}

/** What `openFrameSource` returns: a frame source that also counts its frames. */
export interface CountedFrameSource extends FrameSource {
  /** The frames seen since the source opened; a preview's rate is how fast `taken` grows. */
  frameCounts(): FrameCounts;
}

/**
 * Opens a capture item as a source of cropped, scaled RGBA frames. This is
 * the one place the frame pool and Win2D meet. The picture is drawn with a
 * linear filter on the GPU; the device is the shared one, or the shared
 * software one with `isSoftwareRenderer`.
 *
 * @param options - The item, the rate and whether the cursor is drawn.
 * @returns The source; close it when done.
 * @throws {Error} when Windows refuses the capture
 */
export function openFrameSource({ item, targetFramesPerSecond, isCursorCaptured, isSoftwareRenderer = false }: FrameSourceOptions) {
  const device = CanvasDevice.getSharedDevice(isSoftwareRenderer);
  const source = openMonitorSource({
    device,
    item,
    targetFramesPerSecond,
    isCursorCaptured
  });
  const renderer = createRegionRenderer({
    device,
    interpolation: CanvasImageInterpolation.Linear
  });
  // Windows delivers a frame only when the screen changes: the newest one is kept.
  let held: GrabbedFrame | undefined = undefined;
  let taken = 0;

  function takeNewest() {
    const fresh = source.nextFrame();
    const isFresh = fresh !== undefined;
    if (isFresh) {
      held?.close();
      held = fresh;
      taken += 1;
    }
  }

  // The pool is drained at the stream's own rate, not only when a frame is read: once its buffers
  // fill, Windows drops every newer frame until one is taken, so a source read once a second would
  // hand back a frame from just after the last read and never the screen as it is now. Windows
  // paces the frames at the rate; the drain runs at twice it, since a tick drawn at the same rate as
  // the frames slips past one now and then and finds two waiting, one of them dropped
  const drain = startTick({
    framesPerSecond: targetFramesPerSecond * DRAIN_OVERSAMPLING,
    onTick: takeNewest
  });
  // The drain does not keep the process alive, but the first frame is found by it: until then a
  // timer that does keeps it running, so an await of `whenFirstFrame` settles
  const awaitingFirst = setInterval(takeNewest, KEEP_ALIVE_MILLISECONDS);
  void source.whenFirstFrame().finally(() => clearInterval(awaitingFirst));

  return {
    surfaceSize: source.size,
    whenFirstFrame: source.whenFirstFrame,
    readFrame({ region, size }: FrameRequest) {
      takeNewest();
      const current = held;
      const isMissing = current === undefined;
      if (isMissing) {
        return undefined;
      }

      const surface = current.bitmap.sizeInPixels;
      const pixels = renderer.render({
        bitmap: current.bitmap,
        plan: capturePlan({
          surface,
          region: region ?? wholeOf(surface),
          output: size
        }),
        size
      });
      return {
        width: size.width,
        height: size.height,
        pixels
      } satisfies CaptureFrame;
    },
    frameCounts() {
      return {
        delivered: source.framesDelivered(),
        taken
      } satisfies FrameCounts;
    },
    setTargetFramesPerSecond(framesPerSecond: number) {
      source.setTargetFramesPerSecond(framesPerSecond);
      drain.setFramesPerSecond(framesPerSecond * DRAIN_OVERSAMPLING);
    },
    close() {
      drain.stop();
      clearInterval(awaitingFirst);
      held?.close();
      held = undefined;
      renderer.close();
      source.close();
      // Direct3D destroys the pool's textures only at its next flush, and until then
      // they keep three handles each; trimming flushes, so a closed source leaves none.
      device.trim();
    }
  } satisfies CountedFrameSource;
}
