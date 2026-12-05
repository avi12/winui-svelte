import { balloons } from "#src/tray/balloons.js";
import { NotifyOperation } from "#src/tray/native.js";
import type { TrayNative } from "#src/tray/native.js";
import { TrayShellChange } from "#src/tray/owner/tray-owner.js";
import { createTrayCore } from "#src/tray/tray-core.js";
import type { TrayIconOptions } from "#src/tray/tray-core.js";
import assert from "node:assert/strict";
import { test } from "node:test";

function start(options: Partial<Omit<TrayIconOptions, "icon">> = {}) {
  const operations: NotifyOperation[] = [];
  const timers = new Set<() => void>();
  const shell = { isAccepting: true };
  let listeners: Parameters<NonNullable<TrayNative["listen"]>>[1] | undefined;
  const native: TrayNative = {
    createOwnerWindow: () => 1n,
    destroyWindow() {},
    loadIcon: () => 1n,
    destroyIcon() {},
    iconSize: () => 16,
    notify({ operation }) {
      operations.push(operation);
      return shell.isAccepting;
    },
    iconRect: () => null,
    readPointer: () => assert.fail("the pointer is not read when the shell's messages arrive"),
    readMessages: () => [],
    listen(_owner, given) {
      listeners = given;
    },
    focusWindow: () => true,
    allowForeground() {}
  };
  const handle = createTrayCore({
    icon: "a.ico",
    ...options,
    extras: [balloons],
    native,
    now: () => 0,
    schedule({ onTick }) {
      timers.add(onTick);
      return () => timers.delete(onTick);
    }
  });
  return {
    handle,
    operations,
    timers,
    shell,
    send: (notification: number) => listeners?.onMessage({
      notification,
      x: 3,
      y: 4
    }),
    change: (change: TrayShellChange) => listeners?.onShellChange(change)
  };
}

test("a registered icon runs no timer and reports each gesture from its message", () => {
  const events: string[] = [];
  function record({ gesture }: { gesture: string }) {
    events.push(gesture);
  }

  const { handle, send, timers } = start({
    onclick: record,
    ondoubleclick: record,
    onmiddleclick: record,
    oncontextmenu: record,
    onballoonclick: () => events.push("balloon")
  });
  // A click, a double click's second half, a middle click, a right click, a balloon click.
  for (const notification of [0x400, 0x203, 0x400, 0x208, 0x7b, 0x405]) {
    send(notification);
  }

  assert.deepEqual(events, ["click", "click", "doubleClick", "middleClick", "contextMenu", "balloon"]);
  assert.equal(timers.size, 0);
  handle.remove();
});

test("a restarted shell gets the icon again, and a refused icon is retried only until accepted", () => {
  const { handle, operations, timers, shell, change } = start();
  shell.isAccepting = false;
  change(TrayShellChange.TASKBAR_CREATED);
  assert.equal(handle.isRegistered, false);
  assert.equal(timers.size, 1);
  shell.isAccepting = true;
  for (const tick of timers) {
    tick();
  }

  assert.equal(handle.isRegistered, true);
  assert.equal(timers.size, 0);
  assert.deepEqual(operations.slice(-2), [NotifyOperation.add, NotifyOperation.setVersion]);
  handle.remove();
});
