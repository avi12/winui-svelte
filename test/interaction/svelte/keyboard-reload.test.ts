import { ExampleProcess, IS_WINDOWS_APP_SDK_RESTORED } from "#test/support/example-process.ts";
import { act, read } from "#test/interaction/uia.ts";
import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { after, before, describe, test } from "node:test";
import { TIMEOUT_MILLISECONDS } from "#test/interaction/svelte/session.ts";

// Keyboard focus and hot reload in the interaction example.

const SETTLE_MILLISECONDS = 400;
const HOT_MILLISECONDS = 30_000;

describe("keyboard", { skip: !IS_WINDOWS_APP_SDK_RESTORED }, () => {
  let example: ExampleProcess;

  before(async () => {
    example = ExampleProcess.start({
      entry: "examples/interaction/main.ts",
      flags: ["--view", "keyboard"]
    });
    await example.ask({
      command: {
        cmd: "stats"
      },
      kind: "stats"
    });
  }, { timeout: TIMEOUT_MILLISECONDS });

  after(() => {
    example.kill();
  });

  test("focus moves through the controls in tree order and invoking the focused button presses it", { timeout: TIMEOUT_MILLISECONDS }, async () => {
    const { pid } = example;
    for (const id of ["tab-1", "tab-2", "tab-3"]) {
      act({
        pid,
        id,
        action: "focus"
      });
    }
    act({
      pid,
      id: "tab-3",
      action: "invoke"
    });
    const report = await example.ask({
      command: {
        cmd: "stats"
      },
      kind: "stats"
    });
    // The window's first activation (on a desktop of its own, the first
    // focus call is it) reports the control that already has focus again.
    const focusOrder = String(report["log"])
      .split("|")
      .filter((line, i, lines) => line.startsWith("focus:") && line !== lines[i - 1]);
    assert.deepEqual(focusOrder, ["focus:tab-1", "focus:tab-2", "focus:tab-3"]);
    assert.equal(report["enterPresses"], 1);
  });
});

describe("hot reload", { skip: !IS_WINDOWS_APP_SDK_RESTORED }, () => {
  const panel = path.join(import.meta.dirname, "..", "..", "..", "examples", "interaction", "HotPanel.svelte");
  const original = readFileSync(panel, "utf8");
  let example: ExampleProcess;

  async function labelOf(pid: number) {
    return read({
      pid,
      id: "hot-label"
    }).name;
  }

  async function waitForLabel({ pid, text }: {
    pid: number;
    text: string;
  }) {
    const deadline = Date.now() + HOT_MILLISECONDS;
    while (Date.now() < deadline) {
      const label = await labelOf(pid);
      if (label.includes(text)) {
        return label;
      }

      await new Promise(resolve => setTimeout(resolve, SETTLE_MILLISECONDS));
    }

    throw new Error(`the window never showed "${text}"`);
  }

  before(async () => {
    example = ExampleProcess.start({ entry: "examples/interaction/main.ts" });
    await example.ask({
      command: {
        cmd: "stats"
      },
      kind: "stats"
    });
  }, { timeout: TIMEOUT_MILLISECONDS });

  after(() => {
    writeFileSync(panel, original);
    example.kill();
  });

  test("an edited component is swapped in the open window and the state outside it is kept", { timeout: TIMEOUT_MILLISECONDS }, async () => {
    const { pid } = example;
    for (let i = 0; i < 2; i++) {
      act({
        pid,
        id: "hot-button",
        action: "invoke"
      });
    }

    assert.equal(await labelOf(pid), "hot version A count 2 tally 2");
    writeFileSync(panel, original.replace("version A", "version B"));
    const label = await waitForLabel({
      pid,
      text: "version B"
    });
    assert.match(label, /tally 2$/u, "state outside the component is kept");
    act({
      pid,
      id: "hot-button",
      action: "invoke"
    });
    assert.match(await labelOf(pid), /version B count \d tally 3$/u, "the new component is live");
  });
});
