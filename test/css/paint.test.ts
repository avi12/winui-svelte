import { CELLS, COLORS, CURSOR_COUNT, placeOf } from "./paint/cells.ts";
import { windowPixels } from "#test/graphics/window-pixels.ts";
import { ExampleProcess, IS_WINDOWS_APP_SDK_RESTORED, reportedNumber } from "#test/support/example-process.ts";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import type { TestContext } from "node:test";

// How CSS paints, clips and masks, read from the pixels of a real WinUI window
// (test/css/paint/window.ts), off screen and never activated: a cell for each
// property and the colors it must show. Skipped where the Windows App SDK or
// the Win2D library was not restored.

const TIMEOUT_MILLISECONDS = 180_000;
const SETTLE_MILLISECONDS = 2500;
const DRAW_ATTEMPTS = 12;
const CHANNEL_SLACK = 24;
const NATIVE_LIBRARY = path.join(import.meta.dirname, "..", "..", ".winapp", "bin", process.arch, "Microsoft.Graphics.Canvas.dll");
const IS_AVAILABLE = IS_WINDOWS_APP_SDK_RESTORED && existsSync(NATIVE_LIBRARY);
// The colors the letters of the cells stand for, with the ones only a blend makes
const EXPECTED = new Map<string, string>([...Object.entries(COLORS), ["K", "000000"], ["P", "800080"]]);

type Rgb = ReturnType<typeof windowPixels>[number];

function isNear({ actual, letter }: {
  actual: Rgb | undefined;
  letter: string;
}) {
  const hex = EXPECTED.get(letter) ?? "";
  const channels = [actual?.r, actual?.g, actual?.b];
  return channels.every((channel, iChannel) => {
    const wanted = Number.parseInt(hex.slice(2 * iChannel, 2 * iChannel + 2), 16);
    return Math.abs((channel ?? -CHANNEL_SLACK - 1) - wanted) <= CHANNEL_SLACK;
  });
}

// The colors once the window has drawn: on a busy machine the first frames are late, and there is no red to start from.
async function drawnColors(request: Parameters<typeof windowPixels>[0]) {
  for (let iAttempt = 1; iAttempt < DRAW_ATTEMPTS; iAttempt++) {
    await new Promise(resolve => setTimeout(resolve, SETTLE_MILLISECONDS));
    try {
      return windowPixels(request);
    } catch {
      // Not drawn yet
    }
  }

  return windowPixels(request);
}

// Compares the cells' points with their colors, a test for each cell.
async function checkCells({ context, request, when }: {
  context: TestContext;
  request: Omit<Parameters<typeof windowPixels>[0], "points">;
  when: string;
}) {
  const points = CELLS.flatMap(({ expected }, iCell) => expected.map(([x, y]) => ({
    x: placeOf(iCell).x + x,
    y: placeOf(iCell).y + y
  })));
  const colors = await drawnColors({
    ...request,
    points
  });
  let iPoint = 0;
  for (const { name, expected } of CELLS) {
    const actual = colors.slice(iPoint, iPoint + expected.length);
    iPoint += expected.length;
    await context.test(`${name}${when}`, () => {
      const wrong = expected.filter(([, , letter], i) => !isNear({
        actual: actual[i],
        letter
      }));
      assert.deepEqual(wrong, [], JSON.stringify(actual));
    });
  }
}

test("each cell shows what its CSS says, and again once its class was taken off and put back", {
  skip: !IS_AVAILABLE,
  timeout: TIMEOUT_MILLISECONDS
}, async context => {
  const example = ExampleProcess.startBundle({ file: path.join(import.meta.dirname, "paint", "window.ts") });
  try {
    const report = await example.ask({
      command: {
        cmd: "stats"
      },
      kind: "stats"
    });
    const cursors = reportedNumber({
      report,
      field: "cursors"
    });
    assert.equal(cursors, CURSOR_COUNT, "none, zoom-in and a file are each the element's own cursor");
    const request = {
      pid: example.pid,
      scale: reportedNumber({
        report,
        field: "scale"
      }),
      origin: COLORS.R
    };
    await checkCells({
      context,
      request,
      when: ""
    });
    await example.ask({
      command: {
        cmd: "restyle"
      },
      kind: "restyled"
    });
    await checkCells({
      context,
      request,
      when: ", again"
    });
    example.send({ cmd: "close" });
    assert.equal(await example.exited, 0);
  } finally {
    example.kill();
  }
});
