import { ExampleProcess, IS_WINDOWS_APP_SDK_RESTORED } from "#test/support/example-process.ts";
import { medianOf, pause, stretchesOf } from "#test/support/processor-load.ts";
import assert from "node:assert/strict";
import { test } from "node:test";

// Following the foreground (winui-svelte/window/foreground) in real windows
// (examples/foreground). Each of two windows of the test's own reads the class
// and the process of both through the foreground bindings. The foreground
// belongs to the input desktop, not to each desktop: on a desktop of the
// test's own (`bun run test:windows`) GetForegroundWindow reads no window and
// Windows refuses bringWindowToFront, which the test checks there, so that the
// person at the keyboard never loses the foreground; whether the window
// really takes the front is on the manual checklist (API.md). Then the idle
// cost of each way of following is measured against a window that does not
// follow. No input is sent. Skipped where the Windows App SDK was not restored.

const TIMEOUT_MILLISECONDS = 590_000;
const SETTLE_MILLISECONDS = 10_000;
const PERSON_DESKTOP = "Default";
const NO_WINDOW = "0";
const MAXIMUM_MEDIAN_PERCENT_OF_A_CORE = 1.5;

async function ask({ example, cmd, tracking, hwnd }: {
  example: ExampleProcess;
  cmd: string;
  tracking?: string;
  hwnd?: string;
}) {
  return example.ask({
    command: {
      cmd,
      ...tracking === undefined ? {} : { tracking },
      ...hwnd === undefined ? {} : { hwnd }
    },
    kind: cmd
  });
}

async function startFollowing(tracking: string) {
  const example = ExampleProcess.start({ entry: "examples/foreground/main.ts" });
  const tracked = await ask({
    example,
    cmd: "track",
    tracking
  });
  return {
    example,
    tracked
  };
}

test("the foreground bindings read the class and the process of two windows, and a desktop of its own has no foreground to take", {
  skip: !IS_WINDOWS_APP_SDK_RESTORED,
  timeout: TIMEOUT_MILLISECONDS
}, async () => {
  const started = await Promise.all([startFollowing("polling"), startFollowing("polling")]);
  try {
    const windows = started.map(({ example, tracked }) => ({
      example,
      hwnd: String(tracked["hwnd"])
    }));
    for (const reader of windows) {
      for (const read of windows) {
        const facts = await ask({
          example: reader.example,
          cmd: "facts",
          hwnd: read.hwnd
        });
        assert.equal(facts["isWindow"], true);
        assert.equal(facts["windowProcess"], read.example.pid, "the process that opened the window");
        assert.notEqual(facts["windowClass"], "", "the window's class");
      }
    }

    const isOwnDesktop = started.every(({ tracked }) => tracked["desktop"] !== PERSON_DESKTOP);
    if (!isOwnDesktop) {
      return;
    }

    for (const { example } of windows) {
      const fronted = await ask({
        example,
        cmd: "front"
      });
      assert.equal(fronted["isInFront"], false, "Windows refuses the foreground off the input desktop");
      assert.equal(fronted["current"], NO_WINDOW, "GetForegroundWindow reads no window off the input desktop");
    }
  } finally {
    for (const { example } of started) {
      example.kill();
    }
  }
});

test("following the foreground costs what an idle window costs, in events and in polling", {
  skip: !IS_WINDOWS_APP_SDK_RESTORED,
  timeout: TIMEOUT_MILLISECONDS
}, async () => {
  const medians = new Map<string, number>();
  for (const tracking of ["none", "events", "polling"]) {
    const { example } = await startFollowing(tracking);
    try {
      await pause(SETTLE_MILLISECONDS);
      const percents = await stretchesOf(example.pid);
      const median = medianOf(percents);
      medians.set(tracking, median);
      console.log(`foreground ${tracking}: median ${median.toFixed(2)}%, maximum ${Math.max(...percents).toFixed(2)}% of one core; ${percents.map(percent => percent.toFixed(2)).join(", ")}`);
    } finally {
      example.kill();
    }
  }

  for (const [tracking, median] of medians) {
    assert.ok(median < MAXIMUM_MEDIAN_PERCENT_OF_A_CORE, `${tracking}: the median stretch used ${median.toFixed(2)}% of a core`);
  }
});
