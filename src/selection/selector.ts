import type { ResizeEdge } from "./geometry/edges.ts";
import { DEFAULT_EDGE_REACH, isHorizontalEdge, nearestEdge } from "./geometry/edges.ts";
import type { Point } from "./geometry/geometry.ts";
import { DEFAULT_CORNER_REACH, DEFAULT_LASSO_PADDING, DEFAULT_MINIMUM_SIZE, DEFAULT_MINIMUM_STROKE, gripCorner, isFallingCorner, moveRegion, nearestCorner, rectangleContains, rectangleFromPoints, resizeRegion } from "./geometry/geometry.ts";
import { DEFAULT_MINIMUM_STEP, SelectionCursor, SelectionPhase, SelectionShape, SelectorEventKind } from "#src/selection/state/types.js";
import type { SelectionResult, SelectorEvent, SelectorOptions, SelectorState } from "#src/selection/state/types.js";
import { pointerMoved, pressDown, pressEnded } from "#src/selection/state/pointer.js";

export { DEFAULT_MINIMUM_STEP, SelectionCursor, SelectionPhase, SelectionShape, SelectorEventKind } from "#src/selection/state/types.js";
export type { SelectionResult, SelectorEvent, SelectorLimits, SelectorOptions, SelectorState } from "#src/selection/state/types.js";

/**
 * The start of a selector: nothing selected, nothing happening.
 *
 * @param options - The area and the limits.
 * @returns The state to feed `reduceSelector`.
 */
export function createSelector(options: SelectorOptions) {
  return {
    bounds: options.bounds,
    limits: {
      shape: options.shape ?? SelectionShape.lasso,
      minimumStep: options.minimumStep ?? DEFAULT_MINIMUM_STEP,
      minimumStroke: options.minimumStroke ?? DEFAULT_MINIMUM_STROKE,
      padding: options.padding ?? DEFAULT_LASSO_PADDING,
      minimumSize: options.minimumSize ?? DEFAULT_MINIMUM_SIZE,
      cornerReach: options.cornerReach ?? DEFAULT_CORNER_REACH,
      edgeReach: options.edgeReach ?? DEFAULT_EDGE_REACH
    },
    phase: SelectionPhase.idle,
    stroke: [],
    selection: undefined,
    outline: [],
    resizeGrip: undefined,
    moveGrip: undefined
  } satisfies SelectorState;
}

/**
 * What a pointer event does to the selection, as a pure step. A press on a
 * corner of the selection resizes it, a press inside it moves it, a press
 * anywhere else starts a new one; a stroke too small to be a selection is
 * dropped and the previous selection is gone as soon as the new press began.
 *
 * @param options - The state and the event.
 * @returns The next state; the same object when nothing changed.
 */
export function reduceSelector({ state, event }: {
  state: SelectorState;
  event: SelectorEvent;
}) {
  switch (event.kind) {
    case SelectorEventKind.pointerDown:
      return pressDown({
        state,
        point: event.point
      });
    case SelectorEventKind.pointerMove:
      return pointerMoved({
        state,
        point: event.point
      });
    case SelectorEventKind.pointerUp:
      return pressEnded(state);
    case SelectorEventKind.nudge:
      return nudged({
        state,
        delta: event.delta
      });
    case SelectorEventKind.resizeBy:
      return resizedBy({
        state,
        delta: event.delta
      });
    case SelectorEventKind.clear:
      return createSelector({
        bounds: state.bounds,
        ...state.limits
      });
  }
}

function nudged({ state, delta }: {
  state: SelectorState;
  delta: Point;
}) {
  const { selection } = state;
  const isIdle = state.phase === SelectionPhase.idle && selection !== undefined;
  if (!isIdle) {
    return state;
  }

  return {
    ...state,
    selection: moveRegion({
      selection,
      grip: {
        x: 0,
        y: 0
      },
      pointer: {
        x: selection.x + delta.x,
        y: selection.y + delta.y
      },
      bounds: state.bounds
    })
  } satisfies SelectorState;
}

function resizedBy({ state, delta }: {
  state: SelectorState;
  delta: Point;
}) {
  const { selection } = state;
  const isIdle = state.phase === SelectionPhase.idle && selection !== undefined;
  if (!isIdle) {
    return state;
  }

  return {
    ...state,
    selection: resizeRegion({
      grip: gripCorner({
        selection,
        corner: {
          x: selection.x + selection.width,
          y: selection.y + selection.height
        }
      }),
      pointer: {
        x: selection.x + selection.width + delta.x,
        y: selection.y + selection.height + delta.y
      },
      bounds: state.bounds,
      minimumSize: state.limits.minimumSize
    })
  } satisfies SelectorState;
}

/**
 * The rectangle to draw right now: the live box of a rectangle being dragged,
 * otherwise the selection (a lasso shows its loop, `state.stroke`, meanwhile).
 *
 * @param state - The selector state.
 * @returns The rectangle, or undefined when there is none.
 */
export function visibleRegion(state: SelectorState) {
  const isDraggingRectangle = state.phase === SelectionPhase.draw &&
    state.limits.shape === SelectionShape.rectangle;
  const [first, second] = state.stroke;
  const hasCorners = first !== undefined && second !== undefined;
  const isShowingBox = isDraggingRectangle && hasCorners;
  if (isShowingBox) {
    return rectangleFromPoints({
      first,
      second
    });
  }

  return state.selection;
}

/**
 * What the selector has to offer once the gesture is done.
 *
 * @param state - The selector state.
 * @returns The result, or undefined while nothing is selected.
 */
export function selectionResult(state: SelectorState) {
  const { selection } = state;
  const isUnselected = selection === undefined;
  if (isUnselected) {
    return undefined;
  }

  return {
    region: selection,
    shape: state.limits.shape,
    outline: state.outline
  } satisfies SelectionResult;
}

function edgeCursor(edge: ResizeEdge) {
  const isHorizontal = isHorizontalEdge(edge);
  return isHorizontal ? SelectionCursor.resizeVertical : SelectionCursor.resizeHorizontal;
}

/**
 * The cursor that fits a press at a point: a diagonal resize arrow over a
 * corner, a vertical or horizontal one over an edge, the four-way move arrow
 * over the rest of the selection, the drawing
 * cross everywhere else.
 *
 * @param options - The state and the pointer's point.
 * @returns A CSS cursor name.
 */
export function hoverCursor({ state, point }: {
  state: SelectorState;
  point: Point;
}) {
  const { selection } = state;
  const isUnselected = selection === undefined;
  if (isUnselected) {
    return SelectionCursor.draw;
  }

  const corner = nearestCorner({
    selection,
    point,
    reach: state.limits.cornerReach
  });
  const isAwayFromCorners = corner === undefined;
  if (isAwayFromCorners) {
    const edge = nearestEdge({
      selection,
      point,
      reach: state.limits.edgeReach
    });
    const isOnEdge = edge !== undefined;
    if (isOnEdge) {
      return edgeCursor(edge);
    }

    const isInside = rectangleContains({
      rectangle: selection,
      point
    });
    return isInside ? SelectionCursor.move : SelectionCursor.draw;
  }

  const isFalling = isFallingCorner({
    selection,
    corner
  });
  return isFalling ? SelectionCursor.resizeFalling : SelectionCursor.resizeRising;
}
