import { createSelector, hoverCursor, reduceSelector, SelectionCursor, SelectionPhase, selectionResult, SelectionShape, SelectorEventKind, visibleRegion } from "./selector.ts";
import assert from "node:assert/strict";
import { test } from "node:test";
import { BOUNDS, move, play, press, RELEASE } from "#src/selection/state/test-support/fixtures.js";

const CIRCLE = [
  press({
    x: 200,
    y: 200
  }),
  move({
    x: 300,
    y: 150
  }),
  move({
    x: 400,
    y: 200
  }),
  move({
    x: 300,
    y: 300
  }),
  RELEASE
];

test("a lasso circle becomes a selection and keeps its loop", () => {
  const state = play({
    state: createSelector({ bounds: BOUNDS }),
    events: CIRCLE
  });
  assert.equal(state.phase, SelectionPhase.idle);
  const result = selectionResult(state);
  assert.deepEqual(result?.region, {
    x: 184,
    y: 134,
    width: 232,
    height: 182
  });
  assert.equal(result?.shape, SelectionShape.lasso);
  assert.equal(result?.outline.length, 4);
});

test("a rectangle shows its live box while dragged and selects it on release", () => {
  const dragging = play({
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
        x: 150,
        y: 130
      }),
      move({
        x: 300,
        y: 250
      })
    ]
  });
  assert.deepEqual(visibleRegion(dragging), {
    x: 100,
    y: 100,
    width: 200,
    height: 150
  });
  assert.equal(selectionResult(dragging), undefined);
  const done = reduceSelector({
    state: dragging,
    event: RELEASE
  });
  const result = selectionResult(done);
  assert.deepEqual(result?.region, {
    x: 100,
    y: 100,
    width: 200,
    height: 150
  });
  assert.deepEqual(result?.outline, []);
});

test("a stroke too small is dropped and leaves nothing selected", () => {
  const state = play({
    state: createSelector({ bounds: BOUNDS }),
    events: [
      press({
        x: 50,
        y: 50
      }),
      move({
        x: 53,
        y: 52
      }),
      RELEASE
    ]
  });
  assert.equal(selectionResult(state), undefined);
  assert.equal(state.phase, SelectionPhase.idle);
});

test("moves shorter than the step add no point to a loop", () => {
  const state = play({
    state: createSelector({ bounds: BOUNDS }),
    events: [
      press({
        x: 50,
        y: 50
      }),
      move({
        x: 50.5,
        y: 50.5
      }),
      move({
        x: 60,
        y: 60
      })
    ]
  });
  assert.equal(state.stroke.length, 2);
});

test("after a selection, a press inside moves it, on a corner resizes it, outside starts afresh", () => {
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

  const moved = play({
    state: selected,
    events: [
      press({
        x: 200,
        y: 175
      }),
      move({
        x: 250,
        y: 175
      }),
      RELEASE
    ]
  });
  assert.deepEqual(selectionResult(moved)?.region, {
    x: 150,
    y: 100,
    width: 200,
    height: 150
  });

  const resized = play({
    state: selected,
    events: [
      press({
        x: 300,
        y: 250
      }),
      move({
        x: 400,
        y: 300
      }),
      RELEASE
    ]
  });
  assert.deepEqual(selectionResult(resized)?.region, {
    x: 100,
    y: 100,
    width: 300,
    height: 200
  });

  const fresh = reduceSelector({
    state: selected,
    event: press({
      x: 700,
      y: 500
    })
  });
  assert.equal(fresh.phase, SelectionPhase.draw);
  assert.equal(selectionResult(fresh), undefined);
});

test("clear drops the selection and keeps the limits", () => {
  const selected = play({
    state: createSelector({
      bounds: BOUNDS,
      padding: 4
    }),
    events: CIRCLE
  });
  const cleared = reduceSelector({
    state: selected,
    event: {
      kind: SelectorEventKind.clear
    }
  });
  assert.equal(selectionResult(cleared), undefined);
  assert.equal(cleared.limits.padding, 4);
});

test("the cursor follows what a press would do", () => {
  const empty = createSelector({ bounds: BOUNDS });
  const origin = {
    x: 0,
    y: 0
  };
  assert.equal(
    hoverCursor({
      state: empty,
      point: origin
    }),
    SelectionCursor.draw
  );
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
        y: 175
      }
    }),
    SelectionCursor.move
  );
  assert.equal(
    hoverCursor({
      state: selected,
      point: {
        x: 300,
        y: 250
      }
    }),
    SelectionCursor.resizeFalling
  );
  assert.equal(
    hoverCursor({
      state: selected,
      point: {
        x: 300,
        y: 100
      }
    }),
    SelectionCursor.resizeRising
  );
  assert.equal(
    hoverCursor({
      state: selected,
      point: {
        x: 800,
        y: 500
      }
    }),
    SelectionCursor.draw
  );
});
