import { DISMISSAL_ECHO_MILLISECONDS } from "#src/tray/tray-core.js";
import { MenuItemKind } from "#src/tray/menu/types.js";
import assert from "node:assert/strict";
import { test } from "node:test";
import { command, names, noop, OWNER, start } from "#src/tray/standalone/test-support/fixtures.js";

test("a right click shows the resolved menu at the pointer", async () => {
  const { shown, rightClick, handle } = start({
    menu: [
      command({ id: "open" }),
      {
        kind: MenuItemKind.SEPARATOR,
        id: "line"
      },
      {
        kind: MenuItemKind.COMMAND,
        id: "quit",
        label: "Quit",
        isEnabled: false
      }
    ],
    picks: [undefined]
  });
  await rightClick();
  assert.equal(shown.length, 1);
  assert.deepEqual(shown[0]?.point, {
    x: 110,
    y: 112
  });
  assert.deepEqual(names(shown[0]?.items ?? []), ["open", "line", "quit"]);
  const quit = shown[0]?.items[2];
  assert.equal(quit?.kind === MenuItemKind.COMMAND && quit.isEnabled, false);
  handle.remove();
});

test("a menu given as a function is read each time the menu opens", async () => {
  let currentIds = ["one"];
  const { shown, rightClick, handle } = start({
    menu: () => currentIds.map(id => command({ id })),
    picks: [undefined, undefined]
  });
  await rightClick();
  currentIds = ["one", "two"];
  await rightClick();
  assert.deepEqual(shown.map(entry => names(entry.items)), [["one"], ["one", "two"]]);
  handle.remove();
});

test("the chosen command runs on a later turn, and only that one", async () => {
  const ran: string[] = [];
  const { rightClick, deferred, handle } = start({
    menu: [command({
      id: "open",
      onselect: () => ran.push("open")
    }), command({
      id: "quit",
      onselect: () => ran.push("quit")
    })],
    picks: ["quit"]
  });
  await rightClick();
  assert.deepEqual(ran, [], "not while the menu is closing");
  for (const run of deferred) {
    run();
  }

  assert.deepEqual(ran, ["quit"]);
  handle.remove();
});

test("a command with closeThenRun false runs at once, after the menu is gone", async () => {
  const { rightClick, handle, calls } = start({
    menu: [{
      kind: MenuItemKind.COMMAND,
      id: "now",
      label: "Now",
      closeThenRun: false,
      onselect: () => calls.push("ran")
    }],
    picks: ["now"]
  });
  await rightClick();
  assert.deepEqual(calls.slice(-2), ["menuOwnerDestroyed", "ran"]);
  handle.remove();
});

test("closing the menu with no choice runs nothing", async () => {
  const ran: string[] = [];
  const { rightClick, deferred, handle } = start({
    menu: [command({
      id: "open",
      onselect: () => ran.push("open")
    })],
    picks: [undefined]
  });
  await rightClick();
  assert.deepEqual([ran, deferred.length], [[], 0]);
  handle.remove();
});

test("the menu's owner window exists only while the menu is open, and takes the foreground first", async () => {
  const { calls, rightClick, handle } = start({
    menu: [command({ id: "open" })],
    picks: [undefined]
  });
  assert.equal(calls.includes("createOwnerWindow"), true, "the icon's own owner window");
  const before = calls.length;
  await rightClick();
  assert.deepEqual(calls.slice(before), ["menuOwnerCreated", `focusWindow ${OWNER}`, "choose", "menuOwnerDestroyed"]);
  handle.remove();
});

test("the click that dismissed the menu does not open it again, and the next one does", async () => {
  const { shown, rightClick, handle } = start({
    menu: [command({ id: "open" })],
    picks: [undefined, undefined, undefined]
  });
  await rightClick();
  await rightClick({ gapMilliseconds: DISMISSAL_ECHO_MILLISECONDS - 1 });
  assert.equal(shown.length, 1, "the context-menu message of the dismissing click is an echo");
  await rightClick({ gapMilliseconds: DISMISSAL_ECHO_MILLISECONDS });
  assert.equal(shown.length, 2);
  handle.remove();
});

test("a right click while a menu is open does not open a second one", async () => {
  let release = noop;
  const { shown, rightClick, handle } = start({
    menu: [command({ id: "open" })],
    picks: [undefined],
    hold: new Promise<void>(resolve => {
      release = resolve;
    })
  });
  await rightClick();
  await rightClick();
  assert.equal(shown.length, 1);
  release();
  handle.remove();
});

test("a menu whose owner cannot take the foreground is not opened, so the thread is never held by it", async () => {
  const { calls, shown, refuseFocus, rightClick, handle } = start({
    menu: [command({ id: "open" })],
    picks: ["open"]
  });
  refuseFocus();
  const before = calls.length;
  await rightClick();
  assert.equal(shown.length, 0, "a menu that a click elsewhere cannot dismiss would block the process until a pick");
  assert.deepEqual(calls.slice(before), [
    "menuOwnerCreated",
    `focusWindow ${OWNER}`,
    `focusWindow ${OWNER}`,
    `focusWindow ${OWNER}`,
    "menuOwnerDestroyed"
  ]);
  handle.remove();
});
