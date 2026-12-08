import { indexedSelection } from "./indexed-selection.ts";
import { KeySelection, SelectionKind } from "./key-selection.ts";
import type { SelectionBound } from "./key-selection.ts";
import assert from "node:assert/strict";
import { test } from "node:test";

const ORDER = ["a", "b", "c"];

function setUp(bound: SelectionBound) {
  const selected = new Set<number>();
  const selection = new KeySelection<string>({
    view: {
      kind: SelectionKind.SINGLE,
      selected: indexedSelection({
        control: {
          get size() {
            return selected.size;
          },
          keyAt: index => ORDER[[...selected][index] ?? -1] ?? "",
          select(index) {
            selected.clear();
            selected.add(index);
          },
          deselectAll: () => selected.clear()
        },
        order: () => ORDER
      }),
      boxOf: key => key
    },
    codec: {
      box: key => key,
      unbox: key => key
    },
    bound,
    order: () => ORDER,
    isPaused: () => false
  });
  return {
    selection,
    selected
  };
}

test("the app's key selects the item at its place, and no key deselects", () => {
  const bound: SelectionBound = { selectedKey: "c" };
  const { selection, selected } = setUp(bound);
  selection.apply();
  assert.deepEqual([...selected], [2]);
  bound.selectedKey = undefined;
  selection.apply();
  assert.deepEqual([...selected], []);
});

test("the user's choice becomes the app's key", () => {
  const bound: SelectionBound = {};
  const { selection, selected } = setUp(bound);
  selected.add(1);
  selection.changed();
  assert.equal(bound.selectedKey, "b");
});

test("a key with no item is dropped", () => {
  const bound: SelectionBound = { selectedKey: "gone" };
  const { selection, selected } = setUp(bound);
  selection.apply();
  assert.deepEqual([...selected], []);
  assert.equal(bound.selectedKey, undefined);
});
