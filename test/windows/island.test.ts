import { ExampleProcess, IS_WINDOWS_APP_SDK_RESTORED, reportedNumber } from "#test/support/example-process.ts";
import { scaleOf } from "#src/window/native.js";
import { createForeignWindow } from "#test/windows/foreign-window.ts";
import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";

// A XAML island in a window this process owns and the example process does not:
// the content fills it, follows its size, hot swaps and leaves it open when
// closed. The window is off screen and never activated.

const TIMEOUT_MILLISECONDS = 300_000;
const COMPONENT = path.join(import.meta.dirname, "..", "..", "examples", "island", "IslandApp.svelte");
const OPENED = {
  width: 400,
  height: 300
};
const WIDENED = {
  width: 640,
  height: 300
};

test("content mounts into a window of another process, follows it and hot swaps", {
  skip: !IS_WINDOWS_APP_SDK_RESTORED,
  timeout: TIMEOUT_MILLISECONDS
}, async () => {
  const original = readFileSync(COMPONENT, "utf8");
  const foreign = createForeignWindow(OPENED);
  const example = ExampleProcess.start({ entry: "examples/island/main.ts" });
  function sized(pixels: number) {
    const width = Math.round(pixels / scaleOf(foreign.hwnd));
    return (report: Record<string, unknown>) => Math.round(Number(report["width"])) === width;
  }

  try {
    const opened = await example.ask({
      command: {
        cmd: "attach",
        hwnd: String(foreign.hwnd)
      },
      kind: "size",
      isWanted: sized(OPENED.width)
    });
    assert.ok(
      reportedNumber({
      report: opened,
      field: "height"
    }) > 0
    );
    assert.notEqual(foreign.firstChild(), 0n, "the island is a child of the foreign window");

    // `ask` takes the reports after it starts, so the no-op command only waits
    foreign.resize(WIDENED);
    await example.ask({
      command: {
        cmd: "wait"
      },
      kind: "size",
      isWanted: sized(WIDENED.width)
    });

    // Edited in place, as the package's other hot update tests do, and put back below
    writeFileSync(COMPONENT, original.replace("\"first\"", "\"second\""));
    await example.ask({
      command: {
        cmd: "wait"
      },
      kind: "mounted",
      isWanted: report => report["version"] === "second"
    });
    assert.notEqual(foreign.firstChild(), 0n);

    await example.ask({
      command: {
        cmd: "close"
      },
      kind: "closed"
    });
    assert.equal(foreign.firstChild(), 0n, "closing takes the island's window out");
    assert.ok(foreign.isAlive(), "the host's window stays");

    const doomed = createForeignWindow(OPENED);
    await example.ask({
      command: {
        cmd: "attach",
        hwnd: String(doomed.hwnd)
      },
      kind: "size"
    });
    doomed.destroy();
    await example.ask({
      command: {
        cmd: "close"
      },
      kind: "closed"
    });
  } finally {
    await example.stop();
    foreign.destroy();
    writeFileSync(COMPONENT, original);
  }
});
