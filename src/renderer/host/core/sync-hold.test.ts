import { holdNativeSyncs, renderer } from "#src/renderer/host/host.js";
import type { WinuiElement } from "#src/renderer/host/core/host-types.js";
import { fakeControls, FakePanel } from "#src/renderer/testing/fake-controls.js";
import { registerControls } from "#src/renderer/host/host.js";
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
