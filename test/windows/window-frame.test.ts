import { boundsOf } from "#test/support/example-process.ts";
import { ExampleProcess, IS_WINDOWS_APP_SDK_RESTORED, reportedNumber } from "#test/support/example-process.ts";
import assert from "node:assert/strict";
import { test } from "node:test";
import { FOREGROUND, recordOf, TIMEOUT_MILLISECONDS } from "#test/windows/window-frame-fixtures.ts";

const ROWS_WITH_TITLE_BAR = 2;

const CORNER_RADIUS = 12;

const LAYOUT_MILLISECONDS = 900;

const DOCK_INSET = 6;

const GROWN_LINES = 8;

const MOVE_BY = 40;

// The window after the layout pass that follows a command has resized it.
async function settledInfo(example: ExampleProcess) {
  await new Promise(resolve => setTimeout(resolve, LAYOUT_MILLISECONDS));
  return example.ask({
    command: {
      cmd: "info"
    },
    kind: "info"
  });
}

test("a bare Window with a title bar opens with no control registered by hand", {
  skip: !IS_WINDOWS_APP_SDK_RESTORED,
  timeout: TIMEOUT_MILLISECONDS
}, async () => {
  const example = ExampleProcess.start({ entry: "examples/window-frame/main.ts" });
  try {
    const opened = await example.ask({
      command: {
        cmd: "info"
      },
      kind: "info"
    });
    assert.equal(opened["isOpen"], true);
    const elementHeight = reportedNumber({
      report: opened,
      field: "elementHeight"
    });
    const desiredHeight = reportedNumber({
      report: opened,
      field: "desiredHeight"
    });
    assert.ok(desiredHeight > 0, "the content asks for a height");
    assert.ok(desiredHeight < elementHeight, "a stretched element is as tall as its space; desiredHeight is what its content asks for");
    assert.equal(
      reportedNumber({
        report: opened,
        field: "rowCount"
      }), ROWS_WITH_TITLE_BAR, "the title bar row and the content row"
    );

    await example.ask({
      command: {
        cmd: "trayOnClose",
        value: true
      },
      kind: "trayOnClose"
    });
    const hidden = await example.ask({
      command: {
        cmd: "tryClose"
      },
      kind: "closeTried"
    });
    assert.equal(hidden["isVisible"], false, "hideToTray inside onclosing hides a window that has no taskbar button, without throwing");
    const restored = await example.ask({
      command: {
        cmd: "restore"
      },
      kind: "restored"
    });
    assert.equal(restored["isVisible"], true, "restoreFromTray shows it again");
    await example.ask({
      command: {
        cmd: "trayOnClose",
        value: false
      },
      kind: "trayOnClose"
    });

    example.send({ cmd: "close" });
    assert.equal(await example.exited, 0, "closing the window ends the example");
  } finally {
    example.kill();
  }
});

test("a window opens hidden, and the frame props set what Windows holds for it", {
  skip: !IS_WINDOWS_APP_SDK_RESTORED,
  timeout: TIMEOUT_MILLISECONDS
}, async () => {
  const example = ExampleProcess.start({
    entry: "examples/window-frame/main.ts",
    flags: ["--hidden", "true"],
    env: FOREGROUND
  });
  try {
    const opened = await example.ask({
      command: {
        cmd: "info"
      },
      kind: "info"
    });
    assert.equal(opened["isOpen"], true);
    assert.equal(opened["isVisible"], false, "isHidden opens the window without showing it");
    assert.equal(opened["hasBorder"], true, "a window with no frame prop has its frame");
    assert.equal(opened["isToolWindow"], false);
    assert.equal(opened["isNoActivate"], false);
    assert.equal(opened["isExcludedFromCapture"], false);
    assert.equal(opened["clipSize"], null);

    const shaped = await example.ask({
      command: {
        cmd: "frame",
        isBorderless: true,
        isActivatable: false,
        isToolWindow: true,
        isClickThrough: true,
        isExcludedFromCapture: true,
        isAlwaysOnTop: true,
        cornerRadius: CORNER_RADIUS,
        isHidden: false
      },
      kind: "frame"
    });
    assert.equal(shaped["isVisible"], true, "isHidden={false} shows the window");
    assert.equal(shaped["hasBorder"], false, "isBorderless takes the frame away");
    assert.equal(shaped["hasTitleBar"], false);
    assert.equal(shaped["isNoActivate"], true, "isActivatable={false} is the no-activate style");
    assert.equal(shaped["isToolWindow"], true, "isToolWindow is the tool window style, hidden from Alt+Tab");
    assert.equal(shaped["isTransparent"], true, "isClickThrough is the transparent style");
    assert.equal(shaped["isLayered"], true, "click-through needs a layered window");
    assert.equal(shaped["isExcludedFromCapture"], true);
    assert.equal(shaped["isAlwaysOnTop"], true);
    assert.equal(shaped["isTopmostStyle"], true, "isAlwaysOnTop set while the window was hidden still gives it the topmost style once shown");
    const clip = shaped["clipSize"];
    assert.ok(clip !== null && typeof clip === "object" && !Array.isArray(clip), "cornerRadius clips the window to a region");
    assert.ok(Number(clip["width"]) > 0 && Number(clip["height"]) > 0);

    const plain = await example.ask({
      command: {
        cmd: "frame"
      },
      kind: "frame"
    });
    assert.equal(plain["hasBorder"], true, "dropping isBorderless gives the frame back");
    assert.equal(plain["isNoActivate"], false);
    assert.equal(plain["isToolWindow"], false);
    assert.equal(plain["isTransparent"], false);
    assert.equal(plain["isExcludedFromCapture"], false);
    assert.equal(plain["isAlwaysOnTop"], false);
    assert.equal(plain["clipSize"], null, "dropping cornerRadius takes the clip away");

    const rehidden = await example.ask({
      command: {
        cmd: "frame",
        isHidden: true
      },
      kind: "frame"
    });
    assert.equal(rehidden["isVisible"], false, "isHidden={true} hides an open window");

    example.send({ cmd: "close" });
    assert.equal(await example.exited, 0, "closing the window ends the example");
  } finally {
    example.kill();
  }
});

test("a transparent window that loses its rounded corners keeps a region of its whole size, never none", {
  skip: !IS_WINDOWS_APP_SDK_RESTORED,
  timeout: TIMEOUT_MILLISECONDS
}, async () => {
  const example = ExampleProcess.start({ entry: "examples/window-frame/main.ts" });
  try {
    const transparent = {
      cmd: "frame",
      backdrop: "transparent",
      isBorderless: true
    };
    const rounded = await example.ask({
      command: {
        ...transparent,
        cornerRadius: CORNER_RADIUS
      },
      kind: "frame"
    });
    assert.notEqual(rounded["clipSize"], null, "cornerRadius clips the window to a region");
    const square = await example.ask({
      command: transparent,
      kind: "frame"
    });
    const bounds = boundsOf(square);
    assert.deepEqual(
      square["clipSize"], {
        width: bounds.width,
        height: bounds.height
      }, "a transparent window with no region draws nothing, so it is clipped to its whole size instead"
    );

    example.send({ cmd: "close" });
    assert.equal(await example.exited, 0, "closing the window ends the example");
  } finally {
    example.kill();
  }
});

test("a window follows its content's height with its bottom-right corner pinned", {
  skip: !IS_WINDOWS_APP_SDK_RESTORED,
  timeout: TIMEOUT_MILLISECONDS
}, async () => {
  const example = ExampleProcess.start({ entry: "examples/window-frame/main.ts" });
  try {
    const noActivate = await example.ask({
      command: {
        cmd: "frame",
        isActivatable: false
      },
      kind: "frame"
    });
    assert.equal(noActivate["isNoActivate"], true);

    await example.ask({
      command: {
        cmd: "frame",
        sizeToContent: "height",
        anchor: "bottomRight",
        isBorderless: true
      },
      kind: "frame"
    });
    await example.ask({
      command: {
        cmd: "dock",
        anchor: "bottomRight",
        inset: DOCK_INSET
      },
      kind: "docked"
    });
    const before = boundsOf(await settledInfo(example));
    await example.ask({
      command: {
        cmd: "grow",
        lines: GROWN_LINES
      },
      kind: "grown"
    });
    const grown = boundsOf(await settledInfo(example));
    assert.ok(grown.height > before.height, "more content makes the window taller");
    assert.equal(grown.width, before.width, "height mode keeps the width");
    assert.equal(grown.x + grown.width, before.x + before.width, "the right edge stays");
    assert.equal(grown.y + grown.height, before.y + before.height, "the bottom edge stays: the window grew upward");

    await example.ask({
      command: {
        cmd: "grow",
        lines: 0
      },
      kind: "grown"
    });
    // A borderless window holds its frame and shrinks its clip instead, at
    // the bottom of the frame
    const shrunkInfo = await settledInfo(example);
    const shrunk = boundsOf(shrunkInfo);
    const shrunkClip = recordOf(shrunkInfo["clipSize"]);
    const shownHeight = reportedNumber({
      report: shrunkClip,
      field: "height"
    });
    assert.equal(shownHeight, before.height, "less content shrinks what shows back");
    assert.equal(shrunk.y + shrunk.height, before.y + before.height, "the bottom edge stays");

    const moved = await example.ask({
      command: {
        cmd: "move",
        x: -MOVE_BY,
        y: 0
      },
      kind: "moved"
    });
    const geometry = recordOf(moved["geometry"]);
    assert.equal(
      Math.round(
        boundsOf(moved).x / reportedNumber({
          report: geometry,
          field: "devicePixelRatio"
        })
      ),
      geometry["screenX"],
      "screenX is the left edge in CSS pixels"
    );

    example.send({ cmd: "close" });
    assert.equal(await example.exited, 0, "closing the window ends the example");
  } finally {
    example.kill();
  }
});
