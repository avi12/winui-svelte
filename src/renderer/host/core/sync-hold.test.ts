import { holdNativeSyncs, renderer } from "#src/renderer/host/host.js";
import type { WinuiElement } from "#src/renderer/host/core/host-types.js";
import { FakeBorder, FakeButton, fakeControls, FakePanel } from "#src/renderer/testing/fake-controls.js";
import { registerControls, watchRoot } from "#src/renderer/host/host.js";
import assert from "node:assert/strict";
import { test } from "node:test";

// The renderer's native syncs held while a swap changes the tree, on stand-in controls.

registerControls(fakeControls);

// The container each control is in now
const owners = new WeakMap<object, string>();

// A panel element and the calls its control's collection gets, as "<name>:<call>:<index>"
function panel({ name, calls }: {
  readonly name: string;
  readonly calls: string[];
}) {
  const element: WinuiElement = renderer.createElement("fake-panel");
  const { control } = element.native;
  assert.ok(control instanceof FakePanel);
  const { children } = control;
  const { insertAt, removeAt } = children;
  children.insertAt = (index, item) => {
    // WinUI refuses a control that has a parent
    assert.equal(owners.get(item), undefined, `${name} takes a control ${owners.get(item)} still holds`);
    owners.set(item, name);
    calls.push(`${name}:insert:${index}`);
    insertAt.call(children, index, item);
  };
  children.removeAt = index => {
    owners.delete(children.items[index] ?? {});
    calls.push(`${name}:remove:${index}`);
    removeAt.call(children, index);
  };
  return {
    element,
    control
  };
}

function scene() {
  const calls: string[] = [];
  const first = panel({
    name: "first",
    calls
  });
  const second = panel({
    name: "second",
    calls
  });
  const leaf: WinuiElement = renderer.createElement("fake-panel");
  const root = renderer.createElement("fake-panel");
  renderer.insert(root, first.element, null);
  renderer.insert(root, second.element, null);
  renderer.insert(first.element, leaf, null);
  calls.length = 0;
  return {
    calls,
    first,
    second,
    leaf
  };
}

test("a structure that ends as it was makes no native call", () => {
  const { calls, first, leaf } = scene();
  const release = holdNativeSyncs();
  renderer.remove(leaf);
  renderer.insert(first.element, leaf, null);
  assert.deepEqual(calls, [], "nothing is done while held");
  release();
  assert.deepEqual(calls, []);
  assert.deepEqual(first.control.children.items.length, 1);
});

test("a control that moves between two containers is out of the first before it is put in the second", () => {
  const { calls, first, second, leaf } = scene();
  const release = holdNativeSyncs();
  // The second container changes first, so a sync in that order would put the control in before it left the first
  renderer.insert(second.element, renderer.createElement("fake-panel"), null);
  renderer.insert(second.element, leaf, null);
  assert.deepEqual(calls, []);
  release();
  assert.deepEqual(calls, ["first:remove:0", "second:insert:0", "second:insert:1"]);
  assert.equal(first.control.children.items.length, 0);
  assert.equal(second.control.children.items.length, 2);
});

test("held syncs nest: only the outermost release does them", () => {
  const { calls, first, second, leaf } = scene();
  const outer = holdNativeSyncs();
  const inner = holdNativeSyncs();
  renderer.insert(second.element, leaf, null);
  inner();
  inner();
  assert.deepEqual(calls, []);
  outer();
  assert.deepEqual(calls, ["first:remove:0", "second:insert:0"]);
  assert.equal(first.control.children.items.length, 0);
});

test("syncs are made at once when nothing is held", () => {
  const { calls, second, leaf } = scene();
  renderer.insert(second.element, leaf, null);
  assert.ok(calls.includes("second:insert:0"));
});

test("a property that ends with the control it has is not set again, as that would close an open menu", () => {
  const button: WinuiElement = renderer.createElement("fake-button");
  const property = renderer.createElement("property");
  const [flyout, other] = [renderer.createElement("fake-flyout"), renderer.createElement("fake-flyout")];
  renderer.setAttribute(property, "name", "flyout");
  renderer.insert(button, property, null);
  renderer.insert(property, flyout, null);
  const { control } = button.native;
  assert.ok(control instanceof FakeButton);
  let held = control.flyout;
  assert.ok(held !== null);
  const written: (object | null)[] = [];
  Object.defineProperty(control, "flyout", {
    get: () => held,
    set(value: object | null) {
      written.push(value);
      held = value;
    }
  });

  const release = holdNativeSyncs();
  renderer.remove(flyout);
  renderer.insert(property, flyout, null);
  release();
  assert.deepEqual(written, []);

  const releaseOther = holdNativeSyncs();
  renderer.remove(flyout);
  renderer.insert(property, other, null);
  releaseOther();
  assert.deepEqual(written, [other.native.control]);
});

test("a control that changes places in its panel is moved, never taken out", () => {
  const { calls, first, leaf } = scene();
  const next: WinuiElement = renderer.createElement("fake-panel");
  renderer.insert(first.element, next, null);
  const { items } = first.control.children;
  Object.assign(first.control.children, {
    move(from: number, to: number) {
      calls.push(`first:move:${from}:${to}`);
      items.splice(to, 0, ...items.splice(from, 1));
    }
  });
  calls.length = 0;

  const release = holdNativeSyncs();
  renderer.insert(first.element, next, leaf);
  release();
  assert.deepEqual(calls, ["first:move:1:0"]);
  assert.deepEqual(items, [next.native.control, leaf.native.control]);
});

test("the root of a mount target leaves its place before the panel written around it takes it", () => {
  const calls: string[] = [];
  const leaf: WinuiElement = renderer.createElement("fake-panel");
  const around = panel({
    name: "around",
    calls
  });
  const target = renderer.createFragment();
  renderer.insert(target, leaf, null);
  const { control } = leaf.native;
  assert.ok(control !== null);
  owners.set(control, "the mount target's place");
  watchRoot({
    fragment: target,
    onChange(root) {
      assert.equal(root, around.control);
      owners.delete(control);
    }
  });

  const release = holdNativeSyncs();
  renderer.insert(target, around.element, null);
  renderer.insert(around.element, leaf, null);
  release();
  assert.deepEqual(calls, ["around:insert:0"]);
});

test("a control leaves the one it was the only child of before a panel nearer the root takes it", () => {
  const { calls, first, leaf } = scene();
  const border: WinuiElement = renderer.createElement("fake-border");
  const property = renderer.createElement("property");
  renderer.setAttribute(property, "name", "child");
  renderer.insert(first.element, border, null);
  renderer.insert(border, property, null);
  renderer.insert(property, leaf, null);
  const { control } = border.native;
  assert.ok(control instanceof FakeBorder);
  let child = control.child;
  const held = leaf.native.control;
  assert.ok(held !== null && child === held);
  owners.set(held, "border");
  Object.defineProperty(control, "child", {
    get: () => child,
    set(value: object | null) {
      child = value;

      if (value === null) {
        owners.delete(held);
      }
    }
  });
  calls.length = 0;

  const release = holdNativeSyncs();
  renderer.insert(first.element, leaf, border);
  release();
  assert.equal(child, null);
  assert.deepEqual(calls, ["first:insert:0"]);
});

test("a control that refuses what it is given does not keep the others from theirs", () => {
  const { calls, first, second, leaf } = scene();
  const refused: WinuiElement = renderer.createElement("fake-panel");
  const { control } = refused.native;
  assert.ok(control !== null);
  owners.set(control, "elsewhere");
  const release = holdNativeSyncs();
  renderer.insert(first.element, refused, null);
  renderer.insert(second.element, leaf, null);
  assert.throws(release, /elsewhere/u);
  assert.deepEqual(calls, ["first:remove:0", "second:insert:0"]);
});
