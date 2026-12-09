import { createStandaloneTray } from "./standalone-tray.ts";
import { balloons } from "#src/tray/icon/balloons.js";
import { bounds } from "#src/tray/events/bounds.js";
import { defaultProfile } from "#src/tray/menu/profile/default-profile.js";
import { resolveMenu } from "#src/tray/menu/resolve/resolve.js";
import { MenuItemKind } from "#src/tray/menu/types.js";
import { themedIcon } from "#src/tray/icon/themed-icon.js";
import assert from "node:assert/strict";
import { test } from "node:test";
import { command, fakeNative, ICON_RECT, names, noop, start } from "#src/tray/standalone/test-support/fixtures.js";

test("no menu items, no popup: a right click does nothing", async () => {
  const { shown, rightClick, handle } = start({
    menu: undefined,
    picks: []
  });
  await rightClick();
  assert.equal(shown.length, 0);
  handle.remove();
});

test("a stay-open check runs, then the menu reopens at the same point with the new tick", async () => {
  let isOn = false;
  const { shown, rightClick, deferred, handle } = start({
    menu: [{
      kind: MenuItemKind.CHECK,
      id: "mute",
      label: "Mute",
      staysOpen: true,
      isChecked: () => isOn,
      onselect() {
        isOn = !isOn;
      }
    }, command({ id: "quit" })],
    picks: ["mute", "mute", undefined]
  });
  await rightClick();
  assert.equal(shown.length, 3);
  assert.deepEqual(shown.map(({ point }) => point), [shown[0]?.point, shown[0]?.point, shown[0]?.point]);
  const ticks = shown.map(({ items }) => {
    const [first] = items;
    return first?.kind === MenuItemKind.CHECK && first.isChecked;
  });
  assert.deepEqual(ticks, [false, true, false]);
  assert.equal(deferred.length, 0);
  handle.remove();
});

test("submenus reach the popup with their children, lazy ones made when the menu opens", async () => {
  let count = 0;
  const { shown, rightClick, handle } = start({
    menu: [{
      kind: MenuItemKind.SUBMENU,
      id: "recent",
      label: "Recent",
      items() {
        count += 1;
        return [command({ id: "first" })];
      }
    }],
    picks: [undefined, undefined]
  });
  assert.equal(count, 0, "nothing exists while idle");
  await rightClick();
  await rightClick();
  assert.equal(count, 2);
  assert.deepEqual(names(shown[1]?.items ?? []), ["recent[first]"]);
  handle.remove();
});

test("the profile, or a function that gives it, decides what shows each time", async () => {
  let hidden: readonly ("open" | "quit")[] = ["open"];
  const { shown, rightClick, handle } = start({
    menu: [command({ id: "open" }), command({ id: "quit" })],
    picks: [undefined, undefined],
    profile: () => ({
      ...defaultProfile<"open" | "quit">(),
      hidden
    })
  });
  await rightClick();
  hidden = [];
  await rightClick();
  assert.deepEqual(shown.map(({ items }) => names(items)), [["quit"], ["open", "quit"]]);
  handle.remove();
});

test("a profile with an id that is not in the menu, or a line of the wrong shape, does not compile", () => {
  const { native } = fakeNative();
  function schedule() {
    return noop;
  }

  createStandaloneTray({
    icon: "a.ico",
    menu: [command({ id: "open" })],
    profile: {
      ...defaultProfile(),
      // @ts-expect-error "nope" is not an id of the menu
      hidden: ["nope"]
    },
    native,
    schedule
  }).remove();
  // @ts-expect-error a profile without the full resolver would be ignored
  createStandaloneTray({
    icon: "a.ico",
    menu: [command({ id: "open" })],
    profile: defaultProfile(),
    native,
    schedule
  }).remove();
  createStandaloneTray({
    icon: "a.ico",
    menu: [command({ id: "open" })],
    resolve: resolveMenu,
    profile: defaultProfile(),
    native,
    schedule
  }).remove();
  createStandaloneTray({
    icon: "a.ico",
    menu: [{
      kind: MenuItemKind.COMMAND,
      id: "open",
      label: "Open",
      // @ts-expect-error a command has no group
      group: "a"
    }],
    native,
    schedule
  }).remove();
  createStandaloneTray({
    icon: "a.ico",
    // @ts-expect-error a separator needs an id like every line
    menu: [{ kind: MenuItemKind.SEPARATOR }],
    native,
    schedule
  }).remove();
});

test("notify and bounds exist on the handle only with their extras, and a themed icon only with its extra", () => {
  const { native } = fakeNative();
  function schedule() {
    return noop;
  }

  const plain = createStandaloneTray({
    icon: "a.ico",
    native,
    schedule
  });
  function usePlain() {
    // @ts-expect-error notify needs the balloons extra
    plain.notify({ title: "x" });
    // @ts-expect-error bounds needs the bounds extra
    plain.bounds();
  }

  assert.equal("notify" in plain, false);
  assert.equal("bounds" in plain, false);
  assert.equal(typeof usePlain, "function");
  plain.remove();
  createStandaloneTray({
    // @ts-expect-error a light and dark pair needs the themedIcon extra
    icon: {
      forLightTaskbar: "dark.ico",
      forDarkTaskbar: "light.ico"
    },
    native,
    schedule
  }).remove();
  const full = createStandaloneTray({
    icon: {
      forLightTaskbar: "dark.ico",
      forDarkTaskbar: "light.ico"
    },
    extras: [balloons, bounds, themedIcon],
    native,
    schedule
  });
  full.notify({ title: "x" });
  assert.deepEqual(full.bounds(), ICON_RECT);
  full.remove();
});
