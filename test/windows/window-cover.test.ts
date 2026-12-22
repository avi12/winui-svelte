import { boundsOf } from "#test/support/example-process.ts";
import { ExampleProcess, IS_WINDOWS_APP_SDK_RESTORED } from "#test/support/example-process.ts";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { test } from "node:test";
import { FOREGROUND, recordOf, TIMEOUT_MILLISECONDS } from "#test/windows/window-frame-fixtures.ts";

const HOST_GONE_MILLISECONDS = 30_000;

// A covering window is seen on the real desktop, so this test runs only when
// asked for: WINUI_SVELTE_COVER_TEST=1.
const IS_COVER_TEST_WANTED = process.env["WINUI_SVELTE_COVER_TEST"] === "1";

const RESIZE_FRAME = 8;

const REGION = {
  x: 240,
  y: 120,
  width: 800,
  height: 600
};

async function covered({ example, region }: {
  example: ExampleProcess;
  region?: typeof REGION;
}) {
  const report = await example.ask({
    command: region === undefined ? { cmd: "cover" } : {
      cmd: "cover",
      region: true,
      ...region
    },
    kind: "covered"
  });
  return {
    bounds: boundsOf(report),
    target: recordOf(report["target"]),
    display: recordOf(report["displayBounds"]),
    client: recordOf(report["clientSize"])
  };
}

test("cover puts a borderless window exactly over the primary display, or a region of it", {
  skip: !IS_WINDOWS_APP_SDK_RESTORED || !IS_COVER_TEST_WANTED && "set WINUI_SVELTE_COVER_TEST=1: the window covers the screen",
  timeout: TIMEOUT_MILLISECONDS
}, async () => {
  const example = ExampleProcess.start({ entry: "examples/window-frame/main.ts" });
  try {
    await example.ask({
      command: {
        cmd: "frame",
        isBorderless: true,
        isResizable: false,
        isActivatable: false,
        isToolWindow: true
      },
      kind: "frame"
    });
    const whole = await covered({ example });
    assert.deepEqual(whole.bounds, whole.display, "the window is exactly the display");
    assert.deepEqual(whole.target, whole.display, "cover returns the bounds it applied");

    const part = await covered({
      example,
      region: REGION
    });
    assert.deepEqual(part.bounds, {
      x: Number(part.display["x"]) + REGION.x,
      y: Number(part.display["y"]) + REGION.y,
      width: REGION.width,
      height: REGION.height
    }, "the region is placed from the display's top left, in physical pixels");

    await example.ask({
      command: {
        cmd: "frame",
        isBorderless: true,
        isResizable: true,
        isActivatable: false,
        isToolWindow: true
      },
      kind: "frame"
    });
    const resizable = await covered({ example });
    const gap = resizable.bounds.width - Number(resizable.client["width"]);
    assert.ok(gap > 0 && gap <= 2 * RESIZE_FRAME, "without isResizable={false} the resize frame shrinks the client area");

    example.send({ cmd: "close" });
    assert.equal(await example.exited, 0);
  } finally {
    example.kill();
  }
});

test("cover places a hidden window before it first shows, and oncovered fires once it is visible", {
  skip: !IS_WINDOWS_APP_SDK_RESTORED || !IS_COVER_TEST_WANTED && "set WINUI_SVELTE_COVER_TEST=1: the window covers the screen",
  timeout: TIMEOUT_MILLISECONDS
}, async () => {
  const example = ExampleProcess.start({
    entry: "examples/window-frame/main.ts",
    flags: ["--hidden", "true"],
    env: FOREGROUND
  });
  try {
    const covering = {
      cmd: "frame",
      isBorderless: true,
      isResizable: false,
      isActivatable: false,
      isToolWindow: true,
      cover: true
    };
    const hidden = await example.ask({
      command: {
        ...covering,
        isHidden: true
      },
      kind: "frame"
    });
    assert.equal(hidden["isVisible"], false);
    assert.equal(hidden["coveredCount"], 0, "oncovered waits for the window to be visible");

    const shown = await example.ask({
      command: {
        ...covering,
        isHidden: false
      },
      kind: "frame"
    });
    const whole = await covered({ example });
    assert.equal(shown["isVisible"], true);
    assert.equal(shown["coveredCount"], 1, "oncovered fires once, when the window shows");
    assert.deepEqual(shown["coveredBounds"], whole.display, "the window was placed over the display");

    example.send({ cmd: "close" });
    assert.equal(await example.exited, 0);
  } finally {
    example.kill();
  }
});

test("a window process ends when the host process that started it is gone", {
  skip: !IS_WINDOWS_APP_SDK_RESTORED,
  timeout: TIMEOUT_MILLISECONDS
}, async () => {
  const host = spawn(process.execPath, ["-e", "setInterval(() => {}, 1000)"], { stdio: "ignore" });
  const example = ExampleProcess.start({
    entry: "examples/window-frame/main.ts",
    flags: ["--host-process", String(host.pid)]
  });
  try {
    const opened = await example.ask({
      command: {
        cmd: "info"
      },
      kind: "info"
    });
    assert.equal(opened["isOpen"], true);

    host.kill();
    const left = await Promise.race([
      example.exited,
      new Promise<string>(resolve => setTimeout(() => resolve("still running"), HOST_GONE_MILLISECONDS))
    ]);
    assert.equal(left, 0, "the window process exits by itself, with no command and no input closing");
  } finally {
    host.kill();
    example.kill();
  }
});
