import { ExampleProcess, IS_WINDOWS_APP_SDK_RESTORED, type Report } from "#test/support/example-process.ts";
import assert from "node:assert/strict";
import { test } from "node:test";

// The conditions example (examples/conditions) in a real WinUI window, off
// screen: each command changes what a condition asks about, and the opacity its
// rule gives is read back from WinUI. Nothing here moves the pointer or presses
// a key. Skipped where the Windows App SDK was not restored.

const TIMEOUT_MILLISECONDS = 300_000;
const WHOLE = 100;
/** Each command with the opacities, in hundredths, the window has after it. */
const STEPS: readonly (readonly [command: string, expected: Readonly<Record<string, number>>])[] = [
  ["stats", {
    layered: 21,
    imported: 12,
    supported: 22,
    sized: WHOLE,
    roomy: 32,
    styled: 41,
    schemed: WHOLE,
    maximized: WHOLE,
    "snapped-one": 71,
    "snapped-two": WHOLE,
    more: 72,
    back: WHOLE,
    down: WHOLE
  }],
  ["narrow", {
    sized: 31,
    roomy: WHOLE
  }],
  ["note", { styled: 42 }],
  ["card", { styled: 41 }],
  ["dark", { schemed: 51 }],
  ["scrollOne", {
    "snapped-one": WHOLE,
    "snapped-two": 71,
    more: 72,
    back: 73,
    down: 74
  }],
  ["scrollEnd", {
    "snapped-four": 71,
    more: WHOLE,
    down: 74
  }],
  ["scrollBack", {
    "snapped-one": 71,
    "snapped-two": WHOLE,
    more: 72,
    back: WHOLE,
    down: WHOLE
  }],
  ["maximize", { maximized: 61 }],
  ["restore", { maximized: WHOLE }]
];

function wrongIn({ command, expected, report }: {
  command: string;
  expected: Readonly<Record<string, number>>;
  report: Report;
}) {
  return Object.entries(expected)
    .filter(([name, opacity]) => report[name] !== opacity)
    .map(([name, opacity]) => `${command}: ${name} is ${String(report[name])}, not ${opacity}`);
}

test("a rule follows the container, the window and the stylesheets its conditions name", {
  skip: !IS_WINDOWS_APP_SDK_RESTORED,
  timeout: TIMEOUT_MILLISECONDS
}, async () => {
  const example = ExampleProcess.start({ entry: "examples/conditions/main.ts" });
  try {
    const wrong: string[] = [];
    for (const [command, expected] of STEPS) {
      example.send({ cmd: command });
      const report = await example.settled({
        command: {
          cmd: "stats"
        },
        kind: "stats"
      });
      wrong.push(
        ...wrongIn({
          command,
          expected,
          report
        })
      );
      assert.equal(report["isFancy"], true, "the style set of Gabriola is drawn");
      assert.equal(report["isWebFont"], true, "the font in the WOFF2 file is drawn");
    }

    assert.deepEqual(wrong, []);
  } finally {
    await example.stop();
  }
});
