import { inertGroups } from "./inert-properties.ts";
import { WindowDrag, windowDragGroups } from "./window-drag-properties.ts";
import type { WriteSeam } from "#src/css/translate/engine/property-kit.js";
import { lower } from "#src/css/translate/properties/test-support/fixtures.js";
import assert from "node:assert/strict";
import { test } from "node:test";

const native: WriteSeam = Object.create(null);

function lowered(declarations: string) {
  return lower({
    elementType: "border",
    declarations
  });
}

test("touch-action says whose a touch is", () => {
  assert.deepEqual(lowered("touch-action: none").setters, [["ManipulationMode", "None"]]);
  assert.deepEqual(lowered("touch-action: manipulation").setters, [["ManipulationMode", "System"]]);
  assert.match(lowered("touch-action: tap").errors.join(), /touch-action: expected one of auto, manipulation, none/u);
});

test("an inert element takes no pointer, and the window's host takes the rest of it out of reach", () => {
  const { setters, writes } = lowered("interactivity: inert");
  assert.deepEqual(setters, [["IsHitTestVisible", "False"]]);
  assert.deepEqual(writes, [["inert", "inert"]]);
  const isolated = new Set<object>();
  const [group] = inertGroups({
    isolate(control) {
      isolated.add(control);
      return () => isolated.delete(control);
    }
  });
  const control = {};
  const undo = group?.writes.inert({
    control,
    value: "inert",
    native,
    refreshText: () => undefined
  });
  assert.ok(isolated.has(control));
  undo?.();
  assert.equal(isolated.size, 0);
  assert.deepEqual(lowered("interactivity: auto").writes, []);
});

test("window-drag marks an element as a handle of its window, or as a hole in one", () => {
  const marked: string[] = [];
  const [group] = windowDragGroups({
    mark({ drag }) {
      marked.push(drag);
      return () => undefined;
    }
  });
  for (const value of ["move", "none"]) {
    assert.deepEqual(lowered(`window-drag: ${value}`).writes, [["window-drag", value]]);
    group?.writes["window-drag"]?.({
      control: {},
      value,
      native,
      refreshText: () => undefined
    });
  }

  assert.deepEqual(marked, [WindowDrag.MOVE, WindowDrag.NONE]);
  assert.match(lowered("window-drag: drag").errors.join(), /window-drag: expected one of move, none/u);
});
