import { ExampleProcess, IS_WINDOWS_APP_SDK_RESTORED } from "#test/support/example-process.ts";
import { windowPixels } from "#test/graphics/window-pixels.ts";
import assert from "node:assert/strict";
import { test } from "node:test";
import { z } from "zod";

// How the scroll viewers of examples/css-motion scroll, in a real WinUI window,
// off screen and never activated, with no input sent: what each was given, and
// where it is after `changeView` and `startBringIntoView`.

const TIMEOUT_MILLISECONDS = 600_000;
const START_MILLISECONDS = 240_000;
const SETTLE_MILLISECONDS = 1500;
const MANDATORY = 2;
const NEAR = 0;
const HIDDEN = 2;
const RAW_VIEW = 0;

const STAGE_COLOR = "336699";
const STAGE_RED = 0x33;
const FULL_CHANNEL = 255;
const CHANNEL_SLACK = 16;
// The scroll viewer whose content is linked to it, after three others, a panel and the handle
const LINKED_LEFT = 440;
const LINKED_BOTTOM = 110;

const numbers = z.record(z.string(), z.union([z.number(), z.string(), z.boolean(), z.array(z.number())]));

function wait(milliseconds: number) {
  return new Promise(resolve => setTimeout(resolve, milliseconds));
}

test("a scroll viewer snaps, keeps its scrolls, leaves room and starts where CSS says", {
  skip: !IS_WINDOWS_APP_SDK_RESTORED,
  timeout: TIMEOUT_MILLISECONDS
}, async context => {
  const example = ExampleProcess.start({ entry: "examples/css-motion/main.ts" });
  async function ask(name: string) {
    return numbers.parse(
      await example.ask({
        command: {
          cmd: "ask",
          name
        },
        kind: "ask"
      })
    );
  }

  async function act(name: string) {
    await example.ask({
      command: {
        cmd: "act",
        name
      },
      kind: "act"
    });
    await wait(SETTLE_MILLISECONDS);
  }

  try {
    await example.ask({
      command: {
        cmd: "stage",
        name: "scrolling"
      },
      kind: "stage",
      timeoutMilliseconds: START_MILLISECONDS
    });
    await wait(SETTLE_MILLISECONDS);
    await context.test("overscroll-behavior, scrollbar-width, scroll-snap-type and overflow-anchor are the scroll viewer's own", async () => {
      assert.partialDeepStrictEqual(await ask("snap"), {
        snaps: MANDATORY,
        alignment: NEAR,
        isChained: false,
        bars: HIDDEN,
        ratio: 0,
        isAnchor: true
      });
    });
    await context.test("a scroll to 130 ends on the item that starts at 150", async () => {
      await act("snap");
      assert.equal((await ask("snap"))["offset"], 150);
    });
    await context.test("scroll-padding keeps room under what is brought into view", async () => {
      await act("into-view");
      assert.equal((await ask("into-view"))["offset"], 220);
    });
    await context.test("scroll-margin adds its own", async () => {
      await act("margin");
      assert.equal((await ask("into-view"))["offset"], 380);
    });
    await context.test("scroll-initial-target is in view from the start", async () => {
      assert.equal((await ask("started"))["offset"], 300);
    });
    await context.test("an inert panel is out of reach, and back when it is not", async () => {
      assert.partialDeepStrictEqual(await ask("inert"), {
        isHit: false,
        isTabStop: false,
        view: RAW_VIEW
      });
      await act("free");
      assert.partialDeepStrictEqual(await ask("inert"), {
        isHit: true,
        isTabStop: true
      });
    });
    await context.test("window-drag: move is a caption region where the element is", async () => {
      const { rects, scale } = await ask("drag");
      assert.ok(Array.isArray(rects) && typeof scale === "number");
      assert.deepEqual(rects, [380, 10, 60, 30].map(pixels => Math.round(pixels * scale)));
    });
    await context.test("a key frame at entry 0% and 100% follows the element into the viewport, a percentage being of its size", async () => {
      await act("enter");
      const pixels = windowPixels({
        pid: example.pid,
        scale: 1,
        origin: STAGE_COLOR,
        points: [{
          x: LINKED_LEFT + 4,
          y: LINKED_BOTTOM - 10
        }, {
          x: LINKED_LEFT + 16,
          y: LINKED_BOTTOM - 10
        }, {
          x: LINKED_LEFT + 46,
          y: LINKED_BOTTOM - 10
        }]
      });
      // Half way in: 10 px to the right, and white at half strength over the stage
      const [before, inside, end] = pixels.map(({ r }) => r);
      assert.equal(before, STAGE_RED);
      for (const channel of [inside, end]) {
        assert.ok(Math.abs((channel ?? 0) - (FULL_CHANNEL + STAGE_RED) / 2) < CHANNEL_SLACK, JSON.stringify(pixels));
      }
    });
  } finally {
    await example.stop();
  }
});
