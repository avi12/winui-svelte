import { ExampleProcess, IS_WINDOWS_APP_SDK_RESTORED, reportedNumber } from "#test/support/example-process.ts";
import assert from "node:assert/strict";
import { test } from "node:test";

// The transitions example (examples/transitions) in a real WinUI window, off
// screen and never activated: a card that fades and flies in and out. The card
// must stay in its panel until the outro has run, and end the intro on its own
// opacity. The compositor draws what is between, which no property reports.
// Skipped where the Windows App SDK was not restored.

const TIMEOUT_MILLISECONDS = 300_000;
// The example's transitions run 600 milliseconds.
const HALF_WAY_MILLISECONDS = 250;
const PAST_THE_END_MILLISECONDS = 1200;

function wait(milliseconds: number) {
  return new Promise(resolve => setTimeout(resolve, milliseconds));
}

test("a card flies in, and leaves its panel only once it has flown out", {
  skip: !IS_WINDOWS_APP_SDK_RESTORED,
  timeout: TIMEOUT_MILLISECONDS
}, async () => {
  const example = ExampleProcess.start({ entry: "examples/transitions/main.ts" });
  try {
    const before = await example.ask({
      command: {
        cmd: "stats"
      },
      kind: "stats"
    });
    const titleOnly = reportedNumber({
      report: before,
      field: "children"
    });

    await example.ask({
      command: {
        cmd: "show"
      },
      kind: "shown"
    });
    await wait(PAST_THE_END_MILLISECONDS);
    const shown = await example.ask({
      command: {
        cmd: "stats"
      },
      kind: "stats"
    });
    assert.equal(
      reportedNumber({
        report: shown,
        field: "children"
      }), titleOnly + 1
    );
    assert.equal(
      reportedNumber({
        report: shown,
        field: "opacity"
      }), 1, "the intro ended on the card's own opacity"
    );

    await example.ask({
      command: {
        cmd: "hide"
      },
      kind: "hidden"
    });
    await wait(HALF_WAY_MILLISECONDS);
    const leaving = await example.ask({
      command: {
        cmd: "stats"
      },
      kind: "stats"
    });
    assert.equal(
      reportedNumber({
        report: leaving,
        field: "children"
      }), titleOnly + 1, "still in the panel half way through its outro"
    );
    await wait(PAST_THE_END_MILLISECONDS);
    const gone = await example.ask({
      command: {
        cmd: "stats"
      },
      kind: "stats"
    });
    assert.equal(
      reportedNumber({
        report: gone,
        field: "children"
      }), titleOnly, "gone once the outro ended"
    );
    example.send({ cmd: "close" });
    assert.equal(await example.exited, 0);
  } finally {
    example.kill();
  }
});

test("a class moves an opacity by its CSS transition each time it comes and goes", {
  skip: !IS_WINDOWS_APP_SDK_RESTORED,
  timeout: TIMEOUT_MILLISECONDS
}, async () => {
  const example = ExampleProcess.start({ entry: "examples/transitions/main.ts" });
  try {
    for (const isOn of [true, false, true, false]) {
      await example.ask({
        command: {
          cmd: "dim",
          isOn
        },
        kind: "dimmed"
      });
      await wait(PAST_THE_END_MILLISECONDS);
      const stats = await example.ask({
        command: {
          cmd: "stats"
        },
        kind: "stats"
      });
      const opacity = reportedNumber({
        report: stats,
        field: "titleOpacity"
      });
      assert.equal(opacity.toFixed(1), isOn ? "0.4" : "1.0");
    }

    example.send({ cmd: "close" });
    assert.equal(await example.exited, 0);
  } finally {
    example.kill();
  }
});
