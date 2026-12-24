import { ExampleProcess, IS_WINDOWS_APP_SDK_RESTORED } from "#test/support/example-process.ts";
import assert from "node:assert/strict";
import { test } from "node:test";

// The selectors example (examples/selectors) in a real WinUI window, off screen:
// each command changes one state, and the opacity a rule gives to the element
// (or to another one) is read back from WinUI. Nothing here moves the pointer or
// presses a key. Skipped where the Windows App SDK was not restored.

const TIMEOUT_MILLISECONDS = 300_000;
const WHOLE = 100;
/** Each command with the opacities, in hundredths, the window has after it. */
const STEPS: readonly (readonly [command: string, expected: Readonly<Record<string, number>>])[] = [
  ["stats", {
    label: WHOLE,
    next: WHOLE,
    later: WHOLE,
    more: WHOLE,
    inside: WHOLE,
    field: 41,
    card: WHOLE,
    title: WHOLE,
    word: WHOLE,
    swiss: 62,
    amount: 71,
    form: 81,
    answer: 82,
    player: 85,
    "cell-one": WHOLE,
    "cell-two": WHOLE,
    rows: WHOLE,
    plain: 91,
    "line-a": 24,
    "line-b": 25
  }],
  ["add", {
    "line-a": 24,
    "line-b": 25,
    "line-c": 26
  }],
  ["busy", { label: 11 }],
  ["focus", { label: 12 }],
  ["check", {
    next: 21,
    later: 22
  }],
  ["open", {
    more: 31,
    inside: 32
  }],
  ["type", { field: WHOLE }],
  ["readOnly", { field: 42 }],
  ["badge", { card: 51 }],
  ["unbadge", { card: WHOLE }],
  ["select", { title: 52 }],
  ["rightToLeft", { word: 61 }],
  ["beyond", { amount: 72 }],
  ["report", { answer: 83 }],
  ["answer", {
    answer: 84,
    form: WHOLE
  }],
  ["mute", { player: 86 }],
  ["play", { player: 87 }],
  ["rowCheck", {
    "cell-one": 93,
    "cell-two": WHOLE,
    rows: 95
  }],
  ["listOff", { "cell-two": 94 }]
];

test("a rule follows the state of its element, of another one, and what an element holds", {
  skip: !IS_WINDOWS_APP_SDK_RESTORED,
  timeout: TIMEOUT_MILLISECONDS
}, async () => {
  const example = ExampleProcess.start({ entry: "examples/selectors/main.ts" });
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
        ...Object.entries(expected)
        .filter(([name, opacity]) => report[name] !== opacity)
        .map(([name, opacity]) => `${command}: ${name} is ${String(report[name])}, not ${opacity}`)
      );
      assert.equal(report["placeholder"], "123456");
      assert.equal(report["selection"], "654321");
    }

    assert.deepEqual(wrong, []);
  } finally {
    await example.stop();
  }
});
