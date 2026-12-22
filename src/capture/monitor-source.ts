import type { Size } from "./region.ts";
import { read } from "#src/renderer/host/values/reflect.js";
import { CanvasBitmap } from "#winui/microsoft/graphics/canvas/CanvasBitmap";
import type { CanvasDevice } from "#winui/microsoft/graphics/canvas/CanvasDevice";
import type { Direct3D11CaptureFrame } from "#winui/windows/graphics/capture/Direct3D11CaptureFrame";
import { Direct3D11CaptureFramePool } from "#winui/windows/graphics/capture/Direct3D11CaptureFramePool";
import type { GraphicsCaptureItem } from "#winui/windows/graphics/capture/GraphicsCaptureItem";
import type { GraphicsCaptureSession } from "#winui/windows/graphics/capture/GraphicsCaptureSession";
import { IDirect3DDevice } from "#winui/windows/graphics/direct-x/direct3-d11/IDirect3DDevice";
import { DirectXPixelFormat } from "#winui/windows/graphics/direct-x/DirectXPixelFormat";

// The capture of one monitor, as far as the frame pool: the item, the pool,
// the session. Frames are taken by the thread that calls `nextFrame`, at its
// own rate. FrameArrived is never listened to: Windows raises it on a thread of
// its own, and with a handler attached a window's UI thread stopped running its
// timers and commands for good, so the first frame is known when a poll finds it.

// One buffer is held by the caller (the newest frame is kept), one is being drawn into, one is spare.
const POOL_BUFFER_COUNT = 3;
const TICKS_PER_MILLISECOND = 10_000;
// Windows paces the frames: it would otherwise deliver one each time the
// desktop is composed, which beside a faster monitor is more often than this
// monitor's own rate (70 a second for a 60 Hz monitor beside a 120 Hz one at
// half a period). Three quarters of a period lets every frame of the rate
// through and holds back the composition in between.
const MIN_UPDATE_SHARE_OF_PERIOD = 0.75;
const NATIVE_OBJECT = "_obj";

/** A frame of the monitor as a Win2D bitmap, until `close`. */
export interface GrabbedFrame {
  readonly bitmap: CanvasBitmap;
  close(): void;
}

/** What `openMonitorSource` is given. */
export interface MonitorSourceOptions {
  readonly device: CanvasDevice;

  /** The monitor or window to capture. */
  readonly item: GraphicsCaptureItem;
  readonly targetFramesPerSecond: number;
  readonly isCursorCaptured: boolean;
}

const MILLISECONDS_PER_SECOND = 1000;

function framePeriodMilliseconds(framesPerSecond: number) {
  return MILLISECONDS_PER_SECOND / framesPerSecond;
}

function direct3DDeviceOf(device: CanvasDevice) {
  return IDirect3DDevice.from(read(device, NATIVE_OBJECT));
}

function configure({ session, framesPerSecond }: {
  session: GraphicsCaptureSession;
  framesPerSecond: number;
}) {
  const periodTicks = framePeriodMilliseconds(framesPerSecond) * TICKS_PER_MILLISECOND;
  session.minUpdateInterval = { duration: BigInt(Math.floor(periodTicks * MIN_UPDATE_SHARE_OF_PERIOD)) };
}

// The newest frame waiting, and how many were; the older ones are given back to the pool, which is how frames are dropped.
function newestFrameOf(pool: Direct3D11CaptureFramePool) {
  let latest: Direct3D11CaptureFrame | null = pool.tryGetNextFrame();
  const isEmpty = latest === null;
  if (isEmpty) {
    return undefined;
  }

  let waiting = 1;
  for (let newer = pool.tryGetNextFrame(); newer !== null; newer = pool.tryGetNextFrame()) {
    latest.close();
    latest = newer;
    waiting += 1;
  }

  return {
    frame: latest,
    waiting
  };
}

/**
 * Starts capturing a monitor or window, with no border.
 *
 * @param options - The Win2D device, the item, the rate and the cursor.
 * @returns `size`, `whenFirstFrame`, `nextFrame`, `framesDelivered`, `setTargetFramesPerSecond` and `close`.
 * @throws {Error} when Windows refuses the capture (no capability, no consent)
 */
export function openMonitorSource({ device, item, targetFramesPerSecond, isCursorCaptured }: MonitorSourceOptions) {
  const direct3D = direct3DDeviceOf(device);
  const format = DirectXPixelFormat.B8G8R8A8UIntNormalized;
  let poolSize: Size = item.size;
  const pool = Direct3D11CaptureFramePool.createFreeThreaded(direct3D, format, POOL_BUFFER_COUNT, poolSize);
  const session = pool.createCaptureSession(item);
  session.isBorderRequired = false;
  session.isCursorCaptureEnabled = isCursorCaptured;
  configure({
    session,
    framesPerSecond: targetFramesPerSecond
  });
  const firstFrame = Promise.withResolvers<void>();
  session.startCapture();
  let delivered = 0;

  return {
    size: () => poolSize,
    whenFirstFrame: () => firstFrame.promise,
    framesDelivered: () => delivered,
    nextFrame() {
      const newest = newestFrameOf(pool);
      const isMissing = newest === undefined;
      if (isMissing) {
        return undefined;
      }

      const { frame, waiting } = newest;
      delivered += waiting;
      firstFrame.resolve();
      const { contentSize } = frame;
      const isResized = contentSize.width !== poolSize.width || contentSize.height !== poolSize.height;
      if (isResized) {
        poolSize = contentSize;
        pool.recreate(direct3D, format, POOL_BUFFER_COUNT, poolSize);
      }

      const bitmap = CanvasBitmap.createFromDirect3D11Surface(device, frame.surface);
      return {
        bitmap,
        close() {
          bitmap.close();
          frame.close();
        }
      } satisfies GrabbedFrame;
    },
    setTargetFramesPerSecond(framesPerSecond: number) {
      configure({
        session,
        framesPerSecond
      });
    },
    close() {
      session.close();
      pool.close();
    }
  };
}
