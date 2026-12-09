import type { Point } from "#src/selection/geometry/geometry.js";
import type { SelectorEvent, SelectorState } from "#src/selection/selector.js";
import { reduceSelector, SelectorEventKind } from "#src/selection/selector.js";

export const BOUNDS = {
  width: 1000,
  height: 600
};

/** Runs the events through the reducer, one after another. */
export function play({ state, events }: {
  state: SelectorState;
  events: readonly SelectorEvent[];
}) {
  let current = state;
  for (const event of events) {
    current = reduceSelector({
      state: current,
      event
    });
  }

  return current;
}

/** A pointer press at a point. */
export function press(point: Point) {
  return {
    kind: SelectorEventKind.pointerDown,
    point
  } as const;
}

/** A pointer move to a point. */
export function move(point: Point) {
  return {
    kind: SelectorEventKind.pointerMove,
    point
  } as const;
}

export const RELEASE = { kind: SelectorEventKind.pointerUp } as const;
