import { monitorItemOf, openFrameSource, startTick } from "winui-svelte/capture";
import type { CaptureFrame } from "winui-svelte/capture";

// A tile: a frame source on one monitor, drawn at its rate whenever Windows
// delivered a new frame, and the rate it reached over the last second.

const MILLISECONDS_PER_SECOND = 1000;

/** What a tile reports. */
interface TileStats {
  readonly displayId: string;
  readonly targetFramesPerSecond: number;
  readonly framesPerSecond: number;
  readonly deliveredPerSecond: number;
}

/** Opens a tile on the monitor `displayId`, drawing each new frame through `onFrame`, never faster than `refreshRate`. */
export function openTile({ displayId, targetFramesPerSecond, refreshRate, isSoftwareRenderer, size, onFrame }: {
  displayId: bigint;
  targetFramesPerSecond: number;
  refreshRate: number;
  isSoftwareRenderer: boolean;
  size: {
     width: number;
     height: number 
  };
  onFrame: (frame: CaptureFrame) => void;
}) {
  let target = Math.min(targetFramesPerSecond, refreshRate);
  const source = openFrameSource({
    item: monitorItemOf({ displayId }),
    targetFramesPerSecond: target,
    isCursorCaptured: false,
    isSoftwareRenderer
  });
  let drawn = source.frameCounts().taken;
  let last = {
    at: performance.now(),
    ...source.frameCounts()
  };
  let stats: TileStats = {
    displayId: displayId.toString(),
    targetFramesPerSecond: target,
    framesPerSecond: 0,
    deliveredPerSecond: 0
  };
  const draw = startTick({
    framesPerSecond: target,
    onTick() {
      const { taken } = source.frameCounts();
      const isNew = taken !== drawn;
      if (!isNew) {
        return;
      }

      drawn = taken;
      const frame = source.readFrame({
        region: null,
        size
      });
      if (frame) {
        onFrame(frame);
      }
    }
  });
  const sample = setInterval(() => {
    const now = {
      at: performance.now(),
      ...source.frameCounts()
    };
    const seconds = (now.at - last.at) / MILLISECONDS_PER_SECOND;
    stats = {
      displayId: displayId.toString(),
      targetFramesPerSecond: target,
      framesPerSecond: (now.taken - last.taken) / seconds,
      deliveredPerSecond: (now.delivered - last.delivered) / seconds
    };
    last = now;
  }, MILLISECONDS_PER_SECOND);
  sample.unref();
  return {
    stats: () => stats,
    setTargetFramesPerSecond(framesPerSecond: number) {
      target = Math.min(framesPerSecond, refreshRate);
      source.setTargetFramesPerSecond(target);
      draw.setFramesPerSecond(target);
    },
    close() {
      clearInterval(sample);
      draw.stop();
      source.close();
    }
  };
}
