import { createPumpedOwner } from "./pumped-owner.ts";
import { registeredMessage, REPOSTED_NAMES } from "./relay-procedure.ts";
import { createThreadedOwner } from "./threaded-owner.ts";
import { CALLBACK_MESSAGE, createQueueReader, TrayShellChange } from "./tray-owner.ts";
import type { TrayOwner } from "./tray-owner.ts";
import { bindDll } from "#src/win32-calls.js";
import { runMessageHooks } from "#src/window/message-hooks.js";
import assert from "node:assert/strict";
import { test } from "node:test";

// Only messages sent to windows these tests make: nothing is shown, and no input is touched.

const OPTIONS = { skip: process.arch !== "x64" };
const WM_SETTINGCHANGE = 0x1A;
const WM_DISPLAYCHANGE = 0x7E;
const SELECT = {
  wparam: 0x07a30d12n,
  lparam: 0x400n
};
const EXPECTED = [
  SELECT,
  TrayShellChange.TASKBAR_CREATED,
  TrayShellChange.SETTINGS,
  TrayShellChange.SETTINGS
];

const user32 = bindDll({
  dll: "user32.dll",
  functions: {
    send: ["SendMessageW", ["pointer", "u32", "i64", "i64"], "pointer"]
  }
});

function sendEach(hwnd: bigint) {
  user32.send(hwnd, CALLBACK_MESSAGE, SELECT.wparam, SELECT.lparam);
  user32.send(hwnd, registeredMessage("TaskbarCreated"), 0n, 0n);
  user32.send(hwnd, WM_SETTINGCHANGE, 0n, 0n);
  user32.send(hwnd, WM_DISPLAYCHANGE, 0n, 0n);
}

function listenTo({ owner, hwnd, onEach }: {
  owner: TrayOwner;
  hwnd: bigint;
  onEach: (heard: unknown) => void;
}) {
  owner.listen?.(hwnd, {
    onMessage: ({ wparam, lparam }) => onEach({
      wparam,
      lparam
    }),
    onShellChange: onEach
  });
}

test("a pumped owner's sent messages reach the pump's hooks", OPTIONS, () => {
  const owner = createPumpedOwner();
  const hwnd = owner.create();
  const heard: unknown[] = [];
  const readQueue = createQueueReader();
  try {
    listenTo({
      owner,
      hwnd,
      onEach: each => heard.push(each)
    });
    sendEach(hwnd);
    assert.deepEqual(heard, [], "nothing is heard before the pump takes it");
    for (const id of Object.values(REPOSTED_NAMES).map(registeredMessage)) {
      for (const { wparam, lparam } of readQueue({
        hwnd,
        message: id
      })) {
        const isHandled = runMessageHooks({
          hwnd,
          id,
          wParam: wparam,
          lParam: lparam
        });
        assert.equal(isHandled, true);
      }
    }

    assert.deepEqual(heard, EXPECTED);
  } finally {
    owner.destroy(hwnd);
  }
});

test("a threaded owner tells of sent messages with no pump and no timer", OPTIONS, async () => {
  const owner = createThreadedOwner();
  const hwnd = owner.create();
  const heard: unknown[] = [];
  try {
    await new Promise<void>(resolve => {
      listenTo({
        owner,
        hwnd,
        onEach(each) {
          heard.push(each);
          const isComplete = heard.length === EXPECTED.length;
          if (isComplete) {
            resolve();
          }
        }
      });
      sendEach(hwnd);
    });
    assert.deepEqual(heard, EXPECTED);
  } finally {
    owner.destroy(hwnd);
  }
});
