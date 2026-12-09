import { createThumbnailToolbarNative } from "./native.ts";
import { ThumbnailToolbar } from "./toolbar.ts";
import type { ThumbnailButton, ThumbnailButtonSlot, ThumbnailToolbarBackend } from "./toolbar.ts";
import { canRunMachineCode } from "#src/native-code/executable.js";
import { bindDll, wideMemory } from "#src/win32/win32-calls.js";
import { runMessageHooks } from "#src/window/host/message-hooks.js";
import { DynComRawMemory } from "@microsoft/dynwinrt/com/unsafe/raw";
import assert from "node:assert/strict";
import { test } from "node:test";

const PLAY: ThumbnailButton = {
  action: "play",
  title: "Play",
  icon: "play.ico"
};
const HIDDEN = 0x8;
const SLOT_COUNT = 7;

function fakeBackend() {
  const applied: {
    buttons: readonly ThumbnailButtonSlot[];
    isAdded: boolean;
  }[] = [];
  const heard: Parameters<ThumbnailToolbarBackend["listen"]>[0][] = [];
  let stopped = 0;
  const backend: ThumbnailToolbarBackend = {
    listen(options) {
      heard.push(options);
      return () => {
        stopped++;
      };
    },
    apply({ buttons, isAdded }) {
      applied.push({
        buttons,
        isAdded
      });
    }
  };
  return {
    backend,
    applied,
    heard,
    stoppedCount: () => stopped
  };
}

test("the slots are added once, then updated, and unused ones are hidden", () => {
  const { backend, applied, heard, stoppedCount } = fakeBackend();
  const toolbar = new ThumbnailToolbar({
    hwnd: 1n,
    backend
  });
  toolbar.setButtons([{
    ...PLAY,
    isEnabled: false,
    shouldDismissOnClick: true
  }]);
  toolbar.setButtons([]);
  heard[0]?.onTaskbarButtonCreated();
  toolbar.close();
  toolbar.close();
  assert.deepEqual(applied.map(call => call.isAdded), [false, true, false, true]);
  assert.equal(applied[0]?.buttons.length, SLOT_COUNT);
  assert.equal(applied[0]?.buttons[0]?.flags, 0x3);
  assert.equal(applied[0]?.buttons[1]?.flags, HIDDEN);
  assert.equal(applied[1]?.buttons[0]?.flags, HIDDEN);
  assert.equal(stoppedCount(), 1);
  assert.throws(() => toolbar.setButtons([PLAY]), /closed/);
});

test("a click reaches the listeners and onclick with the button's action", () => {
  const { backend, heard } = fakeBackend();
  const toolbar = new ThumbnailToolbar({
    hwnd: 1n,
    backend
  });
  const actions: string[] = [];
  toolbar.onclick = event => actions.push(event.action);
  toolbar.setButtons([PLAY]);
  heard[0]?.onClick(0);
  heard[0]?.onClick(1);
  assert.deepEqual(actions, ["play"]);
});

test("too many buttons, a repeated action and a long title are refused", () => {
  const toolbar = new ThumbnailToolbar({
    hwnd: 1n,
    backend: fakeBackend().backend
  });
  const eight = Array.from({ length: SLOT_COUNT + 1 }, (_, iButton) => ({
    ...PLAY,
    action: String(iButton)
  }));
  assert.throws(() => toolbar.setButtons(eight), RangeError);
  assert.throws(() => toolbar.setButtons([PLAY, PLAY]), TypeError);
  assert.throws(
    () =>
      toolbar.setButtons([{
        ...PLAY,
        title: "a".repeat(260)
      }]),
    RangeError
  );
});

// A window of the test's own that is never shown; the messages are sent to it, so no pointer or focus moves.
test("a WM_COMMAND click sent to a real window comes back through the thread's queue", {
  skip: !canRunMachineCode()
}, () => {
  const user32 = bindDll({
    dll: "user32.dll",
    functions: {
      create: ["CreateWindowExW", ["u32", "pointer", "pointer", "u32", "i32", "i32", "i32", "i32", "pointer", "pointer", "pointer", "pointer"], "pointer"],
      destroy: ["DestroyWindow", ["pointer"], "i32"],
      register: ["RegisterWindowMessageW", ["pointer"], "u32"],
      send: ["SendMessageW", ["pointer", "u32", "i64", "i64"], "pointer"],
      peek: ["PeekMessageW", ["pointer", "pointer", "u32", "u32", "u32"], "i32"]
    }
  });
  const classText = wideMemory("STATIC");
  const createdText = wideMemory("TaskbarButtonCreated");
  const message = DynComRawMemory.allocate(48, 8);
  const hwnd = user32.create(0, classText, classText, 0x80000000, 0, 0, 0, 0, null, null, null, null);
  const clicks: number[] = [];
  let createdCount = 0;
  const stop = createThumbnailToolbarNative().listen({
    hwnd,
    onClick: slot => clicks.push(slot),
    onTaskbarButtonCreated() {
      createdCount++;
    }
  });

  function pump() {
    while (user32.peek(message, hwnd, 0, 0, 1) !== 0) {
      runMessageHooks({
        hwnd: message.readU64(0),
        id: message.readU32(8),
        wParam: message.readU64(16),
        lParam: message.readU64(24)
      });
    }
  }

  try {
    const clicked = 0x1800n << 16n;
    user32.send(hwnd, 0x111, clicked | 3n, 0n);
    user32.send(hwnd, 0x111, 5n, 0n);
    user32.send(hwnd, 0x400, clicked, 0n);
    user32.send(hwnd, user32.register(createdText), 0n, 0n);
    pump();
    assert.deepEqual(clicks, [3]);
    assert.equal(createdCount, 1);

    stop();
    user32.send(hwnd, 0x111, clicked, 0n);
    pump();
    assert.deepEqual(clicks, [3]);
  } finally {
    user32.destroy(hwnd);
    message.release();
    createdText.release();
    classText.release();
  }
});
