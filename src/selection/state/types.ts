import type { CornerGrip, Point } from "#src/selection/geometry/geometry.js";
import type { Rectangle, Size } from "#src/capture/region.js";

/** Pointer moves shorter than this add no point to a loop, so a slow hand does not pile up thousands. */
export const DEFAULT_MINIMUM_STEP = 1.5;

/** How a press-and-drag makes a selection. */
export const SelectionShape = {
  /** Draw a loop; the selection is its padded bounding box. */
  lasso: "lasso",
  /** Drag out a rectangle from one corner to the opposite one. */
  rectangle: "rectangle"
} as const;

/** A way of making a selection, one of the `SelectionShape` values. */
export type SelectionShape = typeof SelectionShape[keyof typeof SelectionShape];

/** What the pointer is doing to the selection. */
export const SelectionPhase = {
  idle: "idle",
  draw: "draw",
  resize: "resize",
  move: "move"
} as const;

/** What the pointer is doing, one of the `SelectionPhase` values. */
export type SelectionPhase = typeof SelectionPhase[keyof typeof SelectionPhase];

/** The pointer cursors, as CSS names, that fit what a press would do at a point. */
export const SelectionCursor = {
  draw: "crosshair",
  move: "move",
  resizeFalling: "nwse-resize",
  resizeRising: "nesw-resize",
  resizeVertical: "ns-resize",
  resizeHorizontal: "ew-resize"
} as const;

/** A CSS cursor name, one of the `SelectionCursor` values. */
export type SelectionCursor = typeof SelectionCursor[keyof typeof SelectionCursor];

/** The kinds of event `reduceSelector` takes. */
export const SelectorEventKind = {
  pointerDown: "pointerDown",
  pointerMove: "pointerMove",
  pointerUp: "pointerUp",
  nudge: "nudge",
  resizeBy: "resizeBy",
  clear: "clear"
} as const;

/** What happens to the selector. */
export type SelectorEvent =
  | {
    readonly kind: typeof SelectorEventKind.pointerDown;
    readonly point: Point;
  }
  | {
    readonly kind: typeof SelectorEventKind.pointerMove;
    readonly point: Point;
  }
  /** The press ended, or the pointer capture was lost: either way the gesture is over. */
  | { readonly kind: typeof SelectorEventKind.pointerUp }
  /** Moves the selection by `delta`, kept inside the area; ignored with no selection or a gesture under way. */
  | {
    readonly kind: typeof SelectorEventKind.nudge;
    readonly delta: Point;
  }
  /** Moves the bottom right corner by `delta`, within the minimum size and the area; ignored like a nudge. */
  | {
    readonly kind: typeof SelectorEventKind.resizeBy;
    readonly delta: Point;
  }
  /** Drops the selection, for a new start. */
  | { readonly kind: typeof SelectorEventKind.clear };

/** What `createSelector` is given. */
export interface SelectorOptions {
  /** The area a selection may lie in, from its own top left: the window's size in device-independent pixels. */
  readonly bounds: Size;

  /** `lasso` by default. */
  readonly shape?: SelectionShape;

  /** A pointer move shorter than this adds no point to a loop; `DEFAULT_MINIMUM_STEP` by default. */
  readonly minimumStep?: number;

  /** A lasso loop narrower or shorter than this is no circle; 10 by default. */
  readonly minimumStroke?: number;

  /** How far a lasso's box grows past its loop; 16 by default. */
  readonly padding?: number;

  /** The smallest side a drawn rectangle or a resized selection may have; 20 by default. */
  readonly minimumSize?: number;

  /** How close to a corner a press takes hold of it to resize; 28 by default. */
  readonly cornerReach?: number;

  /** How close to an edge, between the corners, a press takes hold of it to resize; `DEFAULT_EDGE_REACH` by default. */
  readonly edgeReach?: number;
}

/** The numbers a selector runs with, every option filled in. */
export interface SelectorLimits {
  readonly shape: SelectionShape;
  readonly minimumStep: number;
  readonly minimumStroke: number;
  readonly padding: number;
  readonly minimumSize: number;
  readonly cornerReach: number;
  readonly edgeReach: number;
}

/** Everything a selector knows. Treat it as read-only: `reduceSelector` makes the next one. */
export interface SelectorState {
  readonly bounds: Size;
  readonly limits: SelectorLimits;
  readonly phase: SelectionPhase;

  /** The points of the gesture being drawn: the loop of a lasso, or the two corners of a rectangle. */
  readonly stroke: readonly Point[];

  /** The finished selection, until the next press outside it clears it. */
  readonly selection: Rectangle | undefined;

  /** The loop that made `selection`, for a mask in its shape; empty for a rectangle, a move or a resize. */
  readonly outline: readonly Point[];
  readonly resizeGrip: CornerGrip | undefined;

  /** Where inside the selection a move took hold, so it does not jump to the pointer. */
  readonly moveGrip: Point | undefined;
}

/** What a finished selection comes to. */
export interface SelectionResult {
  /** The selection, in the unit of `bounds`. */
  readonly region: Rectangle;
  readonly shape: SelectionShape;

  /** The lasso loop that made it (`region` stays the box); empty for a rectangle or an edited selection. */
  readonly outline: readonly Point[];
}
