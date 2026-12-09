import type { TrayMessage } from "#src/tray/native.js";
import { NotifyOperation as Operation } from "#src/tray/native.js";
import assert from "node:assert/strict";
import { test } from "node:test";
import { DOWN, MAINTENANCE_TICKS, RELEASED, start } from "#src/tray/core/test-support/fixtures.js";

const MENU_OPEN_MILLISECONDS = 2000;

const CONTEXT_MENU = 0x7b;

test("Enter or Space on the focused icon reaches ondoubleclick, one tick after the shell posted it", () => {
  const events: string[] = [];
  const { native, tick, handle } = start({ ondoubleclick: ({ gesture }) => events.push(gesture) });
  native.messages = [{
    notification: 0x401,
    x: 10,
    y: 20
  }];
  tick();
  assert.deepEqual(events, []);
  tick();
  assert.deepEqual(events, ["doubleClick"]);
  handle.remove();
});

test("the context-menu key reaches oncontextmenu with the anchor the shell gave", () => {
  const anchors: {
    x: number;
    y: number;
  }[] = [];
  const { native, tick, handle } = start({
    oncontextmenu: ({ x, y }) => anchors.push({
      x,
      y
    })
  });
  native.messages = [{
    notification: 0x7b,
    x: -30,
    y: 40
  }];
  tick();
  tick();
  assert.deepEqual(anchors, [{
    x: -30,
    y: 40
  }]);
  handle.remove();
});

test("a mouse click is not reported twice when the shell also posts its message", () => {
  const clicks: string[] = [];
  const { native, tick, handle } = start({ onclick: ({ gesture }) => clicks.push(gesture) });
  native.pointer = {
    ...native.pointer,
    x: 110,
    y: 112,
    left: DOWN,
    isOnTray: true
  };
  tick();
  native.pointer = {
    ...native.pointer,
    left: RELEASED
  };
  native.messages = [{
    notification: 0x400,
    x: 110,
    y: 112
  }];
  tick();
  tick();
  assert.deepEqual(clicks, ["click"]);
  handle.remove();
});

test("what the shell sent while a handler blocked is dropped, so a menu does not open again", () => {
  let opened = 0;
  const { native, clock, tick, handle } = start({
    oncontextmenu() {
      opened++;
      clock.time += MENU_OPEN_MILLISECONDS;
      native.messages = [{
        notification: 0x7b,
        x: 1,
        y: 2
      }];
    }
  });
  native.messages = [{
    notification: 0x7b,
    x: 1,
    y: 2
  }];
  tick();
  tick();
  tick();
  tick();
  assert.equal(opened, 1);
  handle.remove();
});

test("with the shell's messages heard, a menu opens on its context-menu message and not on the polled right click", () => {
  let opened = 0;
  const { native, tick, handle } = start({ oncontextmenu: () => opened++ });
  native.isReceivingMessages = true;
  native.pointer = {
    ...native.pointer,
    x: 110,
    y: 112,
    right: DOWN,
    isOnTray: true
  };
  tick();
  native.pointer = {
    ...native.pointer,
    right: RELEASED
  };
  tick();
  assert.equal(opened, 0);
  native.messages = [{
    notification: 0x7b,
    x: 110,
    y: 112
  }];
  tick();
  tick();
  assert.equal(opened, 1);
  handle.remove();
});

const NOTIFICATION_HANDLER_CASES = [
  [0x401, "onkeyselect", null],
  [0x201, "onpointerdown", "left"],
  [0x204, "onpointerdown", "right"],
  [0x207, "onpointerdown", "middle"],
  [0x202, "onpointerup", "left"],
  [0x205, "onpointerup", "right"],
  [0x208, "onpointerup", "middle"],
  [0x200, "onpointermove", null],
  [0x406, "onpointerenter", null],
  [0x407, "onpointerleave", null],
  [0x402, "onballoonshow", null],
  [0x404, "onballoontimeout", null],
  [0x405, "onballoonclick", null]
] as const;

for (const [notification, handler, button] of NOTIFICATION_HANDLER_CASES) {
  test(`message ${notification.toString(16)} reaches ${handler}`, () => {
    const events: unknown[] = [];
    const { native, tick, handle } = start({ [handler]: (event: unknown) => events.push(event) });
    native.messages = [{
      notification,
      x: 10,
      y: 20
    }];
    tick();
    tick();
    assert.deepEqual(events, [{
       x: 10,
       y: 20,
       button 
    }]);
    handle.remove();
  });
}

function contextMenuAt(x: number) {
  const message: TrayMessage = {
    notification: CONTEXT_MENU,
    x,
    y: 5
  };
  return message;
}

test("a second right click soon after the first opens the menu again", () => {
  const anchors: number[] = [];
  const { native, clock, tick, handle } = start({ oncontextmenu: ({ x }) => anchors.push(x) });
  native.messages = [contextMenuAt(1)];
  tick();
  tick();
  clock.time += 200;
  native.messages = [contextMenuAt(2)];
  tick();
  tick();
  assert.deepEqual(anchors, [1, 2]);
  handle.remove();
});

test("a right click soon after a polled left click still opens the menu", () => {
  const events: string[] = [];
  const { native, clock, tick, handle } = start({
    onclick: ({ gesture }) => events.push(gesture),
    oncontextmenu: ({ gesture }) => events.push(gesture)
  });
  native.isReceivingMessages = true;
  native.pointer = {
    ...native.pointer,
    x: 110,
    y: 112,
    left: DOWN,
    isOnTray: true
  };
  tick();
  native.pointer = {
    ...native.pointer,
    left: RELEASED
  };
  tick();
  clock.time += 100;
  native.messages = [contextMenuAt(110)];
  tick();
  tick();
  assert.deepEqual(events, ["click", "contextMenu"]);
  handle.remove();
});

test("a left click and a right click posted together are both delivered", () => {
  const events: string[] = [];
  const { native, tick, handle } = start({
    onclick: ({ gesture }) => events.push(gesture),
    oncontextmenu: ({ gesture }) => events.push(gesture)
  });
  native.messages = [{
    notification: 0x400,
    x: 1,
    y: 2
  }, contextMenuAt(1)];
  tick();
  tick();
  assert.deepEqual(events, ["click", "contextMenu"]);
  handle.remove();
});

test("a right click straight after a menu that blocked is the click that dismissed it, and is dropped", () => {
  let opened = 0;
  const { native, clock, tick, handle } = start({
    oncontextmenu() {
      opened++;
      clock.time += MENU_OPEN_MILLISECONDS;
    }
  });
  native.messages = [contextMenuAt(1)];
  tick();
  tick();
  clock.time += 50;
  native.messages = [contextMenuAt(1)];
  tick();
  tick();
  assert.equal(opened, 1);
  clock.time += 1000;
  native.messages = [contextMenuAt(1)];
  tick();
  tick();
  assert.equal(opened, 2);
  handle.remove();
});

test("a right click after the shell restarted reaches the menu once the icon is added again", () => {
  let opened = 0;
  const { native, clock, tick, handle } = start({ oncontextmenu: () => opened++ });
  native.rect = null;
  native.isShellAlive = false;
  for (let iTick = 0; iTick < MAINTENANCE_TICKS; iTick++) {
    tick();
  }

  assert.equal(native.operations().filter(operation => operation === Operation.add).length, 2);
  clock.time += 100;
  native.messages = [contextMenuAt(1)];
  tick();
  tick();
  assert.equal(opened, 1);
  handle.remove();
});

test("a handler that throws on a pointer event does not stop the menu from opening", () => {
  let opened = 0;
  const { native, tick, handle } = start({
    onpointermove() {
      throw new Error("a handler of the app failed");
    },
    oncontextmenu: () => opened++
  });
  native.messages = [{
    notification: 0x200,
    x: 1,
    y: 2
  }, contextMenuAt(1)];
  tick();
  assert.throws(tick, /a handler of the app failed/u);
  assert.equal(opened, 1);
  handle.remove();
});
