import { gripEdge, nearestEdge } from "#src/selection/geometry/edges.js";
import type { Point } from "#src/selection/geometry/geometry.js";
import { distanceBetween, dragRegion, gripCorner, lassoRegion, moveRegion, nearestCorner, rectangleContains, resizeRegion } from "#src/selection/geometry/geometry.js";
import { SelectionPhase, SelectionShape } from "#src/selection/state/types.js";
import type { SelectorState } from "#src/selection/state/types.js";

function grabSelection({ state, point }: {
  state: SelectorState;
  point: Point;
}) {
  const { selection } = state;
  const isUnselected = selection === undefined;
  if (isUnselected) {
    return undefined;
  }

  const corner = nearestCorner({
    selection,
    point,
    reach: state.limits.cornerReach
  });
  const isOnCorner = corner !== undefined;
  if (isOnCorner) {
    return {
      ...state,
      phase: SelectionPhase.resize,
      resizeGrip: gripCorner({
        selection,
        corner
      })
    } satisfies SelectorState;
  }

  const edge = nearestEdge({
    selection,
    point,
    reach: state.limits.edgeReach
  });
  const isOnEdge = edge !== undefined;
  if (isOnEdge) {
    return {
      ...state,
      phase: SelectionPhase.resize,
      resizeGrip: gripEdge({
        selection,
        edge
      })
    } satisfies SelectorState;
  }

  const isOnSelection = rectangleContains({
    rectangle: selection,
    point
  });
  if (isOnSelection) {
    return {
      ...state,
      phase: SelectionPhase.move,
      moveGrip: {
        x: point.x - selection.x,
        y: point.y - selection.y
      }
    } satisfies SelectorState;
  }

  return undefined;
}

/** The state after a press. */
export function pressDown({ state, point }: {
  state: SelectorState;
  point: Point;
}) {
  const grabbed = grabSelection({
    state,
    point
  });
  const isGrabbed = grabbed !== undefined;
  if (isGrabbed) {
    return grabbed;
  }

  return {
    ...state,
    phase: SelectionPhase.draw,
    selection: undefined,
    outline: [],
    stroke: [point]
  } satisfies SelectorState;
}

function extendStroke({ state, point }: {
  state: SelectorState;
  point: Point;
}) {
  const isRectangle = state.limits.shape === SelectionShape.rectangle;
  const [origin] = state.stroke;
  const isRectangleDrag = isRectangle && origin !== undefined;
  if (isRectangleDrag) {
    return {
      ...state,
      stroke: [origin, point]
    } satisfies SelectorState;
  }

  const last = state.stroke.at(-1);
  const isTooClose = last !== undefined && distanceBetween({
    first: point,
    second: last
  }) < state.limits.minimumStep;
  if (isTooClose) {
    return state;
  }

  return {
    ...state,
    stroke: [...state.stroke, point]
  } satisfies SelectorState;
}

/** The state after a pointer move. */
export function pointerMoved({ state, point }: {
  state: SelectorState;
  point: Point;
}) {
  const isDrawing = state.phase === SelectionPhase.draw;
  if (isDrawing) {
    return extendStroke({
      state,
      point
    });
  }

  const isResizing = state.phase === SelectionPhase.resize && state.resizeGrip !== undefined;
  if (isResizing) {
    return {
      ...state,
      selection: resizeRegion({
        grip: state.resizeGrip,
        pointer: point,
        bounds: state.bounds,
        minimumSize: state.limits.minimumSize
      })
    } satisfies SelectorState;
  }

  const isMoving = state.phase === SelectionPhase.move && state.selection !== undefined &&
    state.moveGrip !== undefined;
  if (isMoving) {
    return {
      ...state,
      selection: moveRegion({
        selection: state.selection,
        grip: state.moveGrip,
        pointer: point,
        bounds: state.bounds
      })
    } satisfies SelectorState;
  }

  return state;
}

function drawnRegion(state: SelectorState) {
  const isRectangle = state.limits.shape === SelectionShape.rectangle;
  const [first] = state.stroke;
  const second = state.stroke.at(-1);
  const isRectangleDrag = isRectangle && first !== undefined && second !== undefined;
  if (isRectangleDrag) {
    return dragRegion({
      first,
      second,
      bounds: state.bounds,
      minimumSize: state.limits.minimumSize
    });
  }

  return lassoRegion({
    loop: state.stroke,
    bounds: state.bounds,
    minimumStroke: state.limits.minimumStroke,
    padding: state.limits.padding
  });
}

/** The state after the release. */
export function pressEnded(state: SelectorState) {
  const idle = {
    ...state,
    phase: SelectionPhase.idle,
    resizeGrip: undefined,
    moveGrip: undefined
  } satisfies SelectorState;
  const isEndingDraw = state.phase === SelectionPhase.draw;
  if (!isEndingDraw) {
    return idle;
  }

  const drawn = drawnRegion(state);
  const isTooSmall = drawn === undefined;
  if (isTooSmall) {
    return idle;
  }

  const isLasso = state.limits.shape === SelectionShape.lasso;
  return {
    ...idle,
    selection: drawn,
    outline: isLasso ? state.stroke : []
  } satisfies SelectorState;
}
