import { colorAt } from "./capture-fixtures.ts";
import type { Rectangle } from "./window-pixels.ts";
import { bindDll, DWORD_BYTES, I32, POINTER, withMemory } from "#src/win32/win32-calls.js";
import type { CountedFrameSource } from "#src/capture/frame-source.js";
import { setImmediate as nextTurn } from "node:timers/promises";
import { setFlagsFromString } from "node:v8";
import { runInNewContext } from "node:vm";

// What the capture feed tests share: the process's own handle count and
// memory, and the colour of one point of a monitor through a frame source.

const BYTES_PER_MEGABYTE = 1_048_576;
const FIRST_FRAME_MILLISECONDS = 3000;

// A capture item holds a handle until its wrapper is collected: the count is read after a collection.
function collectGarbage() {
  setFlagsFromString("--expose-gc");
  const collect: unknown = runInNewContext("gc");
  const isCallable = typeof collect === "function";
  if (isCallable) {
    collect();
  }
}

/** The handles and the memory this process holds now, after a garbage collection. */
export function resources() {
  collectGarbage();
  const { currentProcess, handleCount } = bindDll({
    dll: "kernel32.dll",
    functions: {
      currentProcess: ["GetCurrentProcess", [], POINTER],
      handleCount: ["GetProcessHandleCount", [POINTER, POINTER], I32]
    }
  });
  const handles = withMemory({
    size: DWORD_BYTES,
    alignment: DWORD_BYTES,
    use(count) {
      handleCount(currentProcess(), count);
      return count.readU32(0);
    }
  });
  return {
    handles,
    megabytes: process.memoryUsage.rss() / BYTES_PER_MEGABYTE
  };
}

/** `resources` once the wrappers a collection found have let go: their finalizers run in a later turn, not in the collection. */
export async function settledResources() {
  collectGarbage();
  await nextTurn();
  return resources();
}

/** Resolves once the source has its first frame, or rejects after 3 seconds. */
export async function firstFrameOf(source: CountedFrameSource) {
  await Promise.race([
    source.whenFirstFrame(),
    new Promise((_resolve, reject) => {
      setTimeout(() => reject(new Error("no frame within 3 seconds")), FIRST_FRAME_MILLISECONDS).unref();
    })
  ]);
}

/** The colour of one pixel of the monitor, at a point in its own pixels, through the source. */
export function colorOnMonitor({ source, point }: {
  source: CountedFrameSource;
  point: {
     x: number;
     y: number 
  };
}) {
  const region: Rectangle = {
    ...point,
    width: 1,
    height: 1
  };
  const frame = source.readFrame({
    region,
    size: {
      width: 1,
      height: 1
    }
  });
  if (frame === undefined) {
    throw new Error("the source has no frame");
  }

  return colorAt({
    frame,
    x: 0,
    y: 0
  });
}
