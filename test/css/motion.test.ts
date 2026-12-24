import { ExampleProcess, IS_WINDOWS_APP_SDK_RESTORED, reportedNumber } from "#test/support/example-process.ts";
import { windowPixels } from "#test/graphics/window-pixels.ts";
import assert from "node:assert/strict";
import { test } from "node:test";

// The transforms of examples/css-motion in a real WinUI window, off screen and
// never activated, read from what Windows draws: Composition turns, projects
// and moves the cards on its own thread, and no control reports where they are.
// Each cell is 100 by 100 with an 80 by 80 card in it, red on its left half and
// yellow on its right.

const TIMEOUT_MILLISECONDS = 600_000;
const START_MILLISECONDS = 240_000;
const STAGE_COLOR = "336699";
const SETTLE_MILLISECONDS = 1500;
const EASED_MILLISECONDS = 4000;
const CHANNEL_SLACK = 24;
const RED = "ff0000";
const YELLOW = "ffff00";
const CELL = "224466";
const STAGE = "336699";
const HEX_RADIX = 16;
const HEX_DIGITS = 2;

/** A point of the stage and the color it must be. */
type Expected = readonly [x: number, y: number, color: string];

function channelsOf(color: string) {
  return Array.from({ length: color.length / HEX_DIGITS }, (_unused, i) => Number.parseInt(color.slice(i * HEX_DIGITS, (i + 1) * HEX_DIGITS), HEX_RADIX));
}

function wait(milliseconds: number) {
  return new Promise(resolve => setTimeout(resolve, milliseconds));
}

// What each cell shows at rest, by the property it is about.
const AT_REST = new Map<string, readonly Expected[]>([
  ["rotate: y 60deg draws the card half as wide about its middle", [[32, 60, CELL], [48, 60, RED], [70, 60, YELLOW], [88, 60, CELL]]],
  ["perspective on the element around draws the near side of a turned card taller", [[146, 14, RED], [182, 14, CELL], [182, 60, YELLOW]]],
  ["perspective() and rotateX() in one list lean the card back", [[236, 90, RED], [324, 90, YELLOW], [240, 40, CELL], [236, 100, CELL]]],
  ["translate: 25% 25% moves a card of 80 by 20 px", [[362, 32, CELL], [374, 44, RED], [446, 44, YELLOW], [374, 116, RED]]],
  ["backface-visibility: hidden hides a card turned away", [[40, 170, CELL], [80, 170, CELL]]],
  ["offset-distance along a polygon puts the middle of a dot on its corner", [[212, 112, YELLOW], [228, 128, YELLOW], [204, 135, CELL], [228, 140, STAGE]]],
  ["offset-distance in key frames ends at the end of the path", [[322, 170, YELLOW], [338, 170, YELLOW], [310, 170, CELL]]],
  ["rotateY() in key frames turns the card in space", [[32, 280, CELL], [48, 280, RED], [70, 280, YELLOW], [88, 280, CELL]]],
  ["scale beside transform acts after it", [[170, 268, RED], [170, 292, YELLOW], [170, 240, CELL]]],
  ["a percentage in a key frame is of the card's size", [[360, 280, CELL], [400, 280, RED], [460, 280, YELLOW]]],
  ["animation-composition: add starts from the element's own transform", [[486, 60, CELL], [494, 60, RED], [564, 60, YELLOW]]],
  ["a card that is not turned yet", [[360, 170, RED], [420, 170, YELLOW], [250, 280, RED], [310, 280, YELLOW], [470, 170, RED]]]
]);

const TURNED = new Map<string, readonly Expected[]>([
  ["a transition of rotateY(180deg) ends mirrored", [[360, 170, YELLOW], [420, 170, RED]]],
  ["a face with a hidden back is gone once it has turned", [[250, 280, CELL], [310, 280, CELL]]]
]);

const EASED = new Map<string, readonly Expected[]>([
  ["a transition of translate follows its timing function", [[472, 170, CELL], [486, 170, RED], [554, 170, YELLOW]]]
]);

test("3D transforms, motion paths and eased transitions are drawn where CSS puts them", {
  skip: !IS_WINDOWS_APP_SDK_RESTORED,
  timeout: TIMEOUT_MILLISECONDS
}, async context => {
  const example = ExampleProcess.start({ entry: "examples/css-motion/main.ts" });
  try {
    const scale = reportedNumber({
      report: await example.ask({
        command: {
          cmd: "stats"
        },
        kind: "stats",
        timeoutMilliseconds: START_MILLISECONDS
      }),
      field: "scale"
    });

    async function check(cells: ReadonlyMap<string, readonly Expected[]>) {
      const points = [...cells.values()].flat();
      const pixels = windowPixels({
        pid: example.pid,
        scale,
        origin: STAGE_COLOR,
        points: points.map(([x, y]) => ({
          x,
          y
        }))
      });
      for (const [name, expected] of cells) {
        await context.test(name, () => {
          for (const point of expected) {
            const [x, y, color] = point;
            const pixel = pixels[points.indexOf(point)];
            const actual = [pixel?.r ?? -1, pixel?.g ?? -1, pixel?.b ?? -1];
            const isNear = channelsOf(color).every((channel, i) => Math.abs(channel - (actual[i] ?? -1)) <= CHANNEL_SLACK);
            assert.ok(isNear, `at ${x},${y}: ${JSON.stringify(pixel)}, expected ${color}`);
          }
        });
      }
    }

    await wait(SETTLE_MILLISECONDS);
    await check(AT_REST);
    await example.ask({
      command: {
        cmd: "flip",
        on: true
      },
      kind: "flip"
    });
    await wait(SETTLE_MILLISECONDS);
    await check(TURNED);
    await wait(EASED_MILLISECONDS);
    await check(EASED);
  } finally {
    await example.stop();
  }
});
