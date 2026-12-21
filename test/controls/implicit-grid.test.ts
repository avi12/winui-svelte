import { ExampleProcess, IS_WINDOWS_APP_SDK_RESTORED } from "#test/support/example-process.ts";
import assert from "node:assert/strict";
import { test } from "node:test";
import { z } from "zod";

// The implicit grid example (examples/implicit-grid) in a real WinUI window:
// a grid with explicit columns and no rows, whose cells name their rows with
// style:grid-row, as a CSS grid takes them. Each week must have a row of its
// own under the weekday names, and a cell moved to a row past the others must
// get one too. Skipped where the Windows App SDK was not restored.

const TIMEOUT_MILLISECONDS = 300_000;
const LAYOUT_MILLISECONDS = 1500;
const DAYS_PER_WEEK = 7;

const statsSchema = z.object({ tops: z.array(z.number()) });

function wait(milliseconds: number) {
  return new Promise(resolve => setTimeout(resolve, milliseconds));
}

test("a grid's cells placed past its rows get implicit rows, also when a cell moves", {
  skip: !IS_WINDOWS_APP_SDK_RESTORED,
  timeout: TIMEOUT_MILLISECONDS
}, async () => {
  const example = ExampleProcess.start({ entry: "examples/implicit-grid/main.ts" });
  async function tops() {
    const report = await example.ask({
      command: {
        cmd: "stats"
      },
      kind: "stats"
    });
    return statsSchema.parse(report).tops;
  }

  try {
    await wait(LAYOUT_MILLISECONDS);
    const placed = await tops();
    const firstWeek = placed[0] ?? 0;
    const secondWeek = placed[DAYS_PER_WEEK] ?? 0;
    assert.ok(firstWeek > 0, "the first week sits under the weekday names");
    assert.ok(secondWeek > firstWeek, "the second week sits under the first");
    assert.deepEqual(new Set(placed.slice(0, DAYS_PER_WEEK)).size, 1, "a week is one row");

    await example.ask({
      command: {
        cmd: "move"
      },
      kind: "moved"
    });
    await wait(LAYOUT_MILLISECONDS);
    const moved = await tops();
    assert.ok((moved.at(-1) ?? 0) > secondWeek, "a cell moved past the last row gets a row of its own");
  } finally {
    await example.stop();
  }
});
