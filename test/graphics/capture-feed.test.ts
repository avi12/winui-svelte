import { colorOnMonitor, firstFrameOf, resources, settledResources } from "./capture-feed-fixtures.ts";
import { BRIGHT_GREEN, isNear } from "./bright-window.ts";
import { CHANNELS, INSET, openBrightWindow } from "#test/graphics/capture-fixtures.ts";
import type { CountedFrameSource } from "#src/capture/index.js";
import { boundsOf, ExampleProcess, IS_WINDOWS_APP_SDK_RESTORED } from "#test/support/example-process.ts";
import { roInitialize } from "@microsoft/dynwinrt";
import { allowBorderlessCapture, monitorItemOf, openFrameSource } from "#src/capture/index.js";
import type { DisplayAreaInfo } from "#src/devices/display/display.js";
import { windowsDisplaySource } from "#src/devices/display/display.js";
import { initWindowsAppSdk } from "#src/window/bootstrap/bootstrap.js";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { z } from "zod";

// The capture feed of winui-svelte/capture against real windows on the screen
// the person works at (Windows.Graphics.Capture composes only the default
// desktop); the windows are never activated. A window marked
// isExcludedFromCapture is missing from a frame and the same window unmarked
// is in it; sources opened and closed 100 times, and a source read for a
// while, leave the process's handles and memory flat (WINUI_SVELTE_SOAK_SECONDS
// lengthens the soak); the software renderer delivers frames; and the tiles of
// examples/capture-tiles take every frame Windows delivers, up to their rate,
// on every monitor.

const TIMEOUT_MILLISECONDS = 600_000;
const NATIVE_LIBRARY = path.join(import.meta.dirname, "..", "..", ".winapp", "bin", process.arch, "Microsoft.Graphics.Canvas.dll");
const IS_AVAILABLE = IS_WINDOWS_APP_SDK_RESTORED && existsSync(NATIVE_LIBRARY);
const SETTLE_MILLISECONDS = 1500;
const COVER_OFFSET = 60;
const RESTARTS = 100;
const WARM_RESTARTS = 10;
const MAX_HANDLE_GROWTH = 40;
const MAX_MEGABYTE_GROWTH = 40;
// Over 10 minutes of reads (measured once) the process's working set climbs for about two minutes,
// then swings between about 210 and 370 MB with no trend while the handles stay flat: the first
// third warms up, and the highest reading of the last third is held to that of the middle one.
const SOAK_SECONDS = Number(process.env["WINUI_SVELTE_SOAK_SECONDS"] ?? "180");
const SOAK_THIRDS = 3;
const SAMPLE_EVERY_FRAMES = 150;
const MAX_SOAK_MEGABYTE_GROWTH = 60;
const SOAK_FRAMES_PER_SECOND = 30;
const MILLISECONDS_PER_SECOND = 1000;
const SOAK_SIZE = {
  width: 1280,
  height: 720
};
const RATE_TOLERANCE = 0.05;
const RATE_SAMPLES = 6;
const RATE_TARGETS = [60, 120];
const PLACE_INSET = 40;
const FOREGROUND = { WINUI_SVELTE_BACKGROUND: "0" };

const statsSchema = z.object({
  tiles: z.array(
           z.object({
    displayId: z.string(),
    framesPerSecond: z.number(),
    deliveredPerSecond: z.number()
  })
         )
});
if (IS_AVAILABLE) {
  roInitialize();
  initWindowsAppSdk();
}

function wait(milliseconds: number) {
  return new Promise(resolve => setTimeout(resolve, milliseconds));
}

// Reads at SOAK_FRAMES_PER_SECOND for SOAK_SECONDS; the highest handles and memory of the middle third and of the last.
async function soakPeaks(source: CountedFrameSource) {
  const frames = SOAK_SECONDS * SOAK_FRAMES_PER_SECOND;
  const third = Math.floor(frames / SOAK_THIRDS);
  const early = {
    handles: 0,
    megabytes: 0
  };
  const late = { ...early };
  for (let iFrame = 0; iFrame < frames; iFrame++) {
    source.readFrame({
      region: null,
      size: SOAK_SIZE
    });
    await wait(MILLISECONDS_PER_SECOND / SOAK_FRAMES_PER_SECOND);
    const isSampled = iFrame >= third && iFrame % SAMPLE_EVERY_FRAMES === 0;
    if (isSampled) {
      const now = resources();
      const peak = iFrame < 2 * third ? early : late;
      peak.handles = Math.max(peak.handles, now.handles);
      peak.megabytes = Math.max(peak.megabytes, now.megabytes);
    }
  }

  return {
    early,
    late
  };
}

// The rate a display's tile reached, over a second at a time for RATE_SAMPLES seconds.
async function averageRate({ example, displayId }: {
  example: ExampleProcess;
  displayId: bigint;
}) {
  let total = 0;
  let delivered = 0;
  for (let iSample = 0; iSample < RATE_SAMPLES; iSample++) {
    await wait(MILLISECONDS_PER_SECOND);
    const report = await example.ask({
      command: {
        cmd: "stats"
      },
      kind: "stats"
    });
    const tile = statsSchema.parse(report).tiles.find(candidate => candidate.displayId === displayId.toString());
    total += tile?.framesPerSecond ?? 0;
    delivered += tile?.deliveredPerSecond ?? 0;
  }

  return {
    reached: total / RATE_SAMPLES,
    delivered: delivered / RATE_SAMPLES
  };
}

// Sets the tiles' target, waits, and measures the tile of `area`: a miss when it
// takes fewer than the frames Windows delivered (up to its rate), or more than its rate.
async function measureTile({ example, area, target }: {
  example: ExampleProcess;
  area: DisplayAreaInfo;
  target: number;
}) {
  await example.ask({
    command: {
      cmd: "target",
      framesPerSecond: target
    },
    kind: "target"
  });
  await wait(SETTLE_MILLISECONDS);
  const { reached, delivered } = await averageRate({
    example,
    displayId: area.id
  });
  // Windows delivers a frame only when the composed desktop changed, and on a 120 Hz monitor it
  // delivered 92 to 117 a second of the example's window across runs: the tile is held to what
  // was delivered when that is less, and never above its rate
  const rate = Math.min(target, area.refreshRate);
  const expected = Math.min(rate, delivered);
  const isClose = reached >= expected * (1 - RATE_TOLERANCE) && reached <= rate * (1 + RATE_TOLERANCE);
  return {
    line: `display ${area.id} at ${area.refreshRate} Hz, target ${target}: ${reached.toFixed(1)} fps taken, ${delivered.toFixed(1)} delivered`,
    misses: isClose ? [] : [`display ${area.id}: ${reached.toFixed(1)} fps for ${expected.toFixed(1)}`]
  };
}

test("a window excluded from capture is missing from a frame, and the same window not excluded is in it", {
  skip: !IS_AVAILABLE,
  timeout: TIMEOUT_MILLISECONDS
}, async context => {
  const found = await openBrightWindow();
  if (found === null) {
    context.skip("another window covers the bright one on every display, so the screen cannot be read");
    return;
  }

  await allowBorderlessCapture();
  const { bright, monitor } = found;
  const cover = ExampleProcess.start({
    entry: "examples/window-frame/main.ts",
    env: FOREGROUND
  });
  try {
    async function shown(isExcludedFromCapture: boolean) {
      await cover.ask({
        command: {
          cmd: "frame",
          isBorderless: true,
          isActivatable: false,
          isAlwaysOnTop: true,
          isExcludedFromCapture
        },
        kind: "frame"
      });
      const info = await cover.ask({
        command: {
          cmd: "info"
        },
        kind: "info"
      });
      const bounds = boundsOf(info);
      await cover.ask({
        command: {
          cmd: "move",
          x: bright.x + INSET - bounds.x,
          y: bright.y + INSET - bounds.y
        },
        kind: "moved"
      });
      await wait(SETTLE_MILLISECONDS);
      const source = openFrameSource({
        item: monitorItemOf(monitor),
        targetFramesPerSecond: SOAK_FRAMES_PER_SECOND,
        isCursorCaptured: false
      });
      try {
        await firstFrameOf(source);
        return colorOnMonitor({
          source,
          point: {
            x: bright.x - monitor.x + INSET + COVER_OFFSET,
            y: bright.y - monitor.y + INSET + COVER_OFFSET
          }
        });
      } finally {
        source.close();
      }
    }

    const excluded = await shown(true);
    assert.ok(
      isNear({
      color: excluded,
      expected: BRIGHT_GREEN
    }), `an excluded window over the bright one leaves it green: ${JSON.stringify(excluded)}`
    );
    const included = await shown(false);
    assert.ok(
      !isNear({
      color: included,
      expected: BRIGHT_GREEN
    }), `the same window, not excluded, covers the green: ${JSON.stringify(included)}`
    );
  } finally {
    cover.kill();
    found.window.close();
  }
});

test("sources opened and closed 100 times, and a source read for a while, leave handles and memory flat", {
  skip: !IS_AVAILABLE,
  timeout: TIMEOUT_MILLISECONDS
}, async context => {
  const [area] = windowsDisplaySource().list();
  assert.ok(area !== undefined, "a display");
  const displayId = area.id;
  function open() {
    return openFrameSource({
      item: monitorItemOf({ displayId }),
      targetFramesPerSecond: SOAK_FRAMES_PER_SECOND,
      isCursorCaptured: false
    });
  }

  async function restart(times: number) {
    for (let iRun = 0; iRun < times; iRun++) {
      const source = open();
      await firstFrameOf(source);
      source.close();
    }
  }

  await restart(WARM_RESTARTS);
  const beforeRestarts = await settledResources();
  await restart(RESTARTS);
  const afterRestarts = await settledResources();
  context.diagnostic(`restarts: ${JSON.stringify(beforeRestarts)} -> ${JSON.stringify(afterRestarts)}`);
  assert.ok(afterRestarts.handles - beforeRestarts.handles < MAX_HANDLE_GROWTH, "handles grew over the restarts");
  assert.ok(afterRestarts.megabytes - beforeRestarts.megabytes < MAX_MEGABYTE_GROWTH, "memory grew over the restarts");

  const source = open();
  try {
    await firstFrameOf(source);
    const { early, late } = await soakPeaks(source);
    context.diagnostic(`peaks of a ${SOAK_SECONDS} s soak, middle third then last third: ${JSON.stringify(early)} -> ${JSON.stringify(late)}`);
    assert.ok(late.handles - early.handles < MAX_HANDLE_GROWTH, "handles grew over the soak");
    assert.ok(late.megabytes - early.megabytes < MAX_SOAK_MEGABYTE_GROWTH, "memory grew over the soak");
  } finally {
    source.close();
  }
});

test("the software renderer delivers frames", {
  skip: !IS_AVAILABLE,
  timeout: TIMEOUT_MILLISECONDS
}, async () => {
  const [area] = windowsDisplaySource().list();
  assert.ok(area !== undefined, "a display");
  const source = openFrameSource({
    item: monitorItemOf({ displayId: area.id }),
    targetFramesPerSecond: SOAK_FRAMES_PER_SECOND,
    isCursorCaptured: false,
    isSoftwareRenderer: true
  });
  try {
    await firstFrameOf(source);
    const frame = source.readFrame({
      region: null,
      size: SOAK_SIZE
    });
    assert.equal(frame?.pixels.length, SOAK_SIZE.width * SOAK_SIZE.height * CHANNELS);
  } finally {
    source.close();
  }
});

test("a tile takes every frame Windows delivers, up to the lower of its target and its monitor's refresh rate, on every monitor", {
  skip: !IS_AVAILABLE,
  timeout: TIMEOUT_MILLISECONDS
}, async context => {
  const areas = windowsDisplaySource().list();
  const misses: string[] = [];
  const example = ExampleProcess.start({
    entry: "examples/capture-tiles/main.ts",
    flags: ["--target", "60"],
    env: FOREGROUND
  });
  try {
    await example.ask({
      command: {
        cmd: "stats"
      },
      kind: "stats",
      isWanted: report => statsSchema.parse(report).tiles.length === areas.length
    });
    for (const area of areas) {
      await example.ask({
        command: {
          cmd: "place",
          x: area.workArea.x + PLACE_INSET,
          y: area.workArea.y + PLACE_INSET
        },
        kind: "placed"
      });
      for (const target of RATE_TARGETS) {
        const measured = await measureTile({
          example,
          area,
          target
        });
        context.diagnostic(measured.line);
        misses.push(...measured.misses);
      }
    }

    assert.deepEqual(misses, [], "every tile within 5 percent of its rate");
  } finally {
    example.kill();
  }
});
