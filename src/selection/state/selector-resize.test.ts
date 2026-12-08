import { gripEdge, nearestEdge, ResizeEdge } from "#src/selection/geometry/edges.js";
import { resizeRegion } from "#src/selection/geometry/geometry.js";
import { formatChord, SELECTION_SHORTCUTS, selectorKeyEvent } from "#src/selection/keyboard.js";
import type { SelectorState } from "#src/selection/selector.js";
import { createSelector, hoverCursor, reduceSelector, SelectionCursor, selectionResult, SelectionShape, SelectorEventKind } from "#src/selection/selector.js";
import assert from "node:assert/strict";
import { test } from "node:test";
import { BOUNDS, move, play, press, RELEASE } from "#src/selection/state/test-support/fixtures.js";

test("an edge between the corners resizes along one axis and keeps the rest", () => {
  const selection = {
    x: 100,
    y: 100,
    width: 200,
    height: 100
  };
  const point = {
    x: 200,
    y: 104
  };
  assert.equal(
    nearestEdge({
      selection,
      point
    }), ResizeEdge.top
  );
  assert.equal(
    nearestEdge({
      selection,
      point: {
        x: 200,
        y: 150
      }
    }),
    undefined
  );
  assert.equal(
    nearestEdge({
      selection,
      point: {
        x: 296,
        y: 150
      }
    }),
    ResizeEdge.right
  );
  const top = gripEdge({
    selection,
    edge: ResizeEdge.top
  });
  assert.deepEqual(
    resizeRegion({
      grip: top,
      pointer: {
        x: 999,
        y: 40
      },
      bounds: BOUNDS
    }),
    {
      x: 100,
      y: 40,
      width: 200,
      height: 160
    }
  );
  const left = gripEdge({
    selection,
    edge: ResizeEdge.left
  });
  assert.deepEqual(
    resizeRegion({
      grip: left,
      pointer: {
        x: 290,
        y: 0
      },
      bounds: BOUNDS
    }),
    {
      x: 280,
      y: 100,
      width: 20,
      height: 100
    }
  );
});

test("a press on an edge resizes the selection and the cursor says which way", () => {
  const selected = play({
    state: createSelector({
      bounds: BOUNDS,
      shape: SelectionShape.rectangle
    }),
    events: [
      press({
        x: 100,
        y: 100
      }),
      move({
        x: 300,
        y: 250
      }),
      RELEASE
    ]
  });
  assert.equal(
    hoverCursor({
      state: selected,
      point: {
        x: 200,
        y: 100
      }
    }),
    SelectionCursor.resizeVertical
  );
  assert.equal(
    hoverCursor({
      state: selected,
      point: {
        x: 300,
        y: 175
      }
    }),
    SelectionCursor.resizeHorizontal
  );
  const resized = play({
    state: selected,
    events: [
      press({
        x: 300,
        y: 175
      }),
      move({
        x: 400,
        y: 10
      }),
      RELEASE
    ]
  });
  assert.deepEqual(selectionResult(resized)?.region, {
    x: 100,
    y: 100,
    width: 300,
    height: 150
  });
});

function selectedBox() {
  return play({
    state: createSelector({
      bounds: BOUNDS,
      shape: SelectionShape.rectangle
    }),
    events: [
      press({
        x: 100,
        y: 100
      }),
      move({
        x: 300,
        y: 250
      }),
      RELEASE
    ]
  });
}

test("a drag that leaves the area keeps working, clamped to it", () => {
  const moved = play({
    state: selectedBox(),
    events: [
      press({
        x: 200,
        y: 175
      }),
      move({
        x: 5000,
        y: -5000
      }),
      RELEASE
    ]
  });
  assert.deepEqual(selectionResult(moved)?.region, {
    x: 800,
    y: 0,
    width: 200,
    height: 150
  });
});

test("Alt and an arrow nudge the selection, Shift makes it ten, the area clamps it", () => {
  const nudge = (state: SelectorState, key: string, isShift = false) => reduceSelector({
    state,
    event: selectorKeyEvent({
      key,
      isAlt: true,
      isShift,
      isControl: false
    }) ?? { kind: SelectorEventKind.clear }
  });
  const once = nudge(selectedBox(), "ArrowRight");
  assert.equal(selectionResult(once)?.region.x, 101);
  const ten = nudge(once, "ArrowDown", true);
  assert.equal(selectionResult(ten)?.region.y, 110);
  const clamped = nudge(nudge(selectedBox(), "ArrowLeft", true), "ArrowUp", true);
  assert.deepEqual(selectionResult(clamped)?.region, {
    x: 90,
    y: 90,
    width: 200,
    height: 150
  });
  assert.equal(
    selectorKeyEvent({
      key: "ArrowUp",
      isAlt: false,
      isShift: false,
      isControl: false
    }),
    undefined
  );
});

test("Ctrl, Alt and an arrow resize from the bottom right within the minimum size", () => {
  const event = selectorKeyEvent({
    key: "ArrowLeft",
    isAlt: true,
    isShift: true,
    isControl: true
  });
  assert.ok(event !== undefined);
  const resized = reduceSelector({
    state: selectedBox(),
    event
  });
  assert.deepEqual(selectionResult(resized)?.region, {
    x: 100,
    y: 100,
    width: 190,
    height: 150
  });
  const shrunk = reduceSelector({
    state: resized,
    event: {
      kind: SelectorEventKind.resizeBy,
      delta: {
        x: -500,
        y: -500
      }
    }
  });
  assert.deepEqual(selectionResult(shrunk)?.region, {
    x: 100,
    y: 100,
    width: 20,
    height: 20
  });
  const empty = createSelector({ bounds: BOUNDS });
  assert.equal(
    reduceSelector({
      state: empty,
      event: {
        kind: SelectorEventKind.nudge,
        delta: {
          x: 1,
          y: 1
        }
      }
    }),
    empty
  );
});

test("every shortcut is in one table that formats for help and drives the key handling", () => {
  const shortcuts = Object.values(SELECTION_SHORTCUTS);
  assert.deepEqual(shortcuts.map(shortcut => formatChord(shortcut.chord)), [
    "Alt+Arrow",
    "Alt+Shift+Arrow",
    "Ctrl+Alt+Arrow",
    "Ctrl+Alt+Shift+Arrow"
  ]);
  for (const shortcut of shortcuts) {
    const event = selectorKeyEvent({
      key: "ArrowDown",
      isAlt: shortcut.chord.isAlt,
      isShift: shortcut.chord.isShift,
      isControl: shortcut.chord.isControl
    });
    assert.equal(event?.kind, shortcut.kind);
    assert.deepEqual(event?.delta, {
      x: 0,
      y: shortcut.step
    });
  }
  const rebound = selectorKeyEvent({
    key: "ArrowLeft",
    isAlt: false,
    isShift: false,
    isControl: false,
    shortcuts: [{
      id: "plain",
      chord: {
        isControl: false,
        isAlt: false,
        isShift: false,
        key: "Arrow"
      },
      kind: SelectorEventKind.nudge,
      step: 5
    }]
  });
  assert.deepEqual(rebound?.delta, {
    x: -5,
    y: 0
  });
  assert.equal(
    selectorKeyEvent({
      key: "ArrowLeft",
      isAlt: true,
      isShift: false,
      isControl: false,
      shortcuts: []
    }),
    undefined
  );
});
