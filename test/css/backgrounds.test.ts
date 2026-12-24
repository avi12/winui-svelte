import { windowPixels } from "#test/graphics/window-pixels.ts";
import { ExampleProcess, IS_WINDOWS_APP_SDK_RESTORED, reportedNumber } from "#test/support/example-process.ts";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";

// The backgrounds example (examples/backgrounds) in a real WinUI window, off
// screen and never activated, read from what Windows draws of it: image files as
// a brush and as tiles, layers over a color, a blend mode, a conic gradient as
// tiles, a color space, gradient text. The target is 200 by 100 at 20, 20.
// Skipped where the Windows App SDK or the Win2D library was not restored.

const TIMEOUT_MILLISECONDS = 500_000;
const NATIVE_LIBRARY = path.join(import.meta.dirname, "..", "..", ".winapp", "bin", process.arch, "Microsoft.Graphics.Canvas.dll");
const IS_AVAILABLE = IS_WINDOWS_APP_SDK_RESTORED && existsSync(NATIVE_LIBRARY);
const STAGE_COLOR = "808080";
const SETTLE_MILLISECONDS = 1500;
const CHANNEL_SLACK = 14;
const EDGE = 20;

const RED = [255, 0, 0];
const LIME = [0, 255, 0];
const BLUE = [0, 0, 255];
const YELLOW = [255, 255, 0];
const NAVY = [0, 0, 128];
const GRAY = [128, 128, 128];
const BLACK = [0, 0, 0];
const WHITE = [255, 255, 255];

interface Expectation {
  className: string;
  /** From the top left of the target, with the color there. */
  points: readonly (readonly [number, number, readonly number[]])[];
}

const QUARTERS = [[50, 25, RED], [150, 25, LIME], [50, 75, BLUE], [150, 75, YELLOW]] as const;

const EXPECTED: readonly Expectation[] = [
  {
    className: "stretched",
    points: QUARTERS
  },
  {
    className: "vector",
    points: QUARTERS
  },
  {
    className: "tiles",
    points: [[5, 2, RED], [15, 2, LIME], [5, 7, BLUE], [15, 7, YELLOW], [105, 52, RED], [195, 97, YELLOW]]
  },
  {
    className: "corner",
    points: [[175, 82, RED], [185, 87, YELLOW], [195, 95, GRAY], [50, 25, GRAY]]
  },
  {
    className: "over-color",
    points: [[10, 10, NAVY], [75, 35, RED], [125, 35, LIME], [75, 65, BLUE], [125, 65, YELLOW], [190, 90, NAVY]]
  },
  {
    className: "shaded",
    points: [[50, 25, [128, 0, 0]], [150, 75, [128, 128, 0]]]
  },
  {
    className: "multiplied",
    points: [[50, 25, RED], [150, 25, LIME], [50, 75, BLACK], [150, 75, YELLOW]]
  },
  {
    className: "board",
    points: [[30, 10, BLACK], [30, 30, WHITE], [10, 30, BLACK], [10, 10, WHITE], [150, 50, BLACK]]
  },
  {
    className: "inside",
    points: [[10, 50, GRAY], [100, 50, RED], [190, 50, GRAY], [100, 90, GRAY]]
  },
  {
    className: "rainbow",
    points: [[1, 50, RED], [67, 50, LIME], [133, 50, BLUE], [100, 50, [0, 255, 255]]]
  },
  {
    className: "wide-gamut",
    points: [[100, 50, [255, 11, 12]]]
  },
  {
    className: "contrast",
    points: [[100, 50, BLACK]]
  },
  {
    // The text under the target, whose own brush the gradient is
    className: "",
    points: [[20, 273, RED], [130, 273, BLUE]]
  }
];

function wait(milliseconds: number) {
  return new Promise(resolve => setTimeout(resolve, milliseconds));
}

test("backgrounds are drawn as CSS means them", {
  skip: !IS_AVAILABLE,
  timeout: TIMEOUT_MILLISECONDS
}, async () => {
  const example = ExampleProcess.start({ entry: "examples/backgrounds/main.ts" });
  try {
    const scale = reportedNumber({
      report: await example.ask({
        command: {
          cmd: "stats"
        },
        kind: "stats",
        timeoutMilliseconds: TIMEOUT_MILLISECONDS
      }),
      field: "scale"
    });
    function colorsAt(points: readonly (readonly [number, number, ...unknown[]])[]) {
      return windowPixels({
        pid: example.pid,
        scale,
        origin: STAGE_COLOR,
        points: points.map(([x, y]) => ({
          x,
          y
        }))
      }).map(({ r: red, g: green, b: blue }) => [red, green, blue]);
    }

    for (const { className, points } of EXPECTED) {
      await example.ask({
        command: {
          cmd: "set",
          class: className
        },
        kind: "set"
      });
      await wait(SETTLE_MILLISECONDS);
      const colors = colorsAt(points.map(([x, y]) => [x + EDGE, y + EDGE] as const));
      for (const [i, [x, y, expected]] of points.entries()) {
        const actual = colors[i] ?? [];
        const isNear = expected.every((channel, iChannel) => Math.abs((actual[iChannel] ?? 0) - channel) <= CHANNEL_SLACK);
        assert.ok(isNear, `${className} at ${x}, ${y}: ${actual.join(" ")} is not near ${expected.join(" ")}`);
      }
    }
  } finally {
    await example.stop();
  }
});
