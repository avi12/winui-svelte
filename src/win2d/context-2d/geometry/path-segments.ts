import type { Matrix3x2, Vector2 } from "#winui/microsoft/graphics/canvas/CanvasDrawingSession";

export const HALF_TURN = Math.PI;

export const FULL_TURN = 2 * Math.PI;

export const QUARTER_TURN = Math.PI / 2;

export const COLLINEAR_TOLERANCE = 1e-9;

/** The kinds of step a path is made of. */
export const SegmentKind = {
  MOVE: "move",
  LINE: "line",
  CUBIC: "cubic",
  QUADRATIC: "quadratic",
  CLOSE: "close"
} as const;

/** One step of a path, in the coordinates the path was drawn in. */
export type Segment =
  | {
    kind: typeof SegmentKind.MOVE;
    to: Vector2;
  }
  | {
    kind: typeof SegmentKind.LINE;
    to: Vector2;
  }
  | {
    kind: typeof SegmentKind.CUBIC;
    control1: Vector2;
    control2: Vector2;
    to: Vector2;
  }
  | {
    kind: typeof SegmentKind.QUADRATIC;
    control: Vector2;
    to: Vector2;
  }
  | {
    kind: typeof SegmentKind.CLOSE;
  };

/** A path that began as one full, unrotated ellipse, kept so that filling it need not trace its curves. */
export interface WholeEllipse {
  x: number;
  y: number;
  radiusX: number;
  radiusY: number;

  /** What moved the ellipse into the coordinates of the steps. */
  projection: Matrix3x2;

  /** How many steps the ellipse is. */
  length: number;
}

/** The matrix a Path2D is added with: a DOMMatrix's a to f; a missing one is the identity's. */
export interface MatrixInit {
  a?: number | undefined;
  b?: number | undefined;
  c?: number | undefined;
  d?: number | undefined;
  e?: number | undefined;
  f?: number | undefined;
}

/** A corner radius of roundRect: a number, or an elliptical `{ x, y }`. */
export type CornerRadius = number | {
  x?: number;
  y?: number;
};

interface Corner {
  x: number;
  y: number;
}

/** The matrix a DOMMatrix-like object names; a missing member is the identity's. */
export function matrixFromInit(init: MatrixInit) {
  return {
    m11: init.a ?? 1,
    m12: init.b ?? 0,
    m21: init.c ?? 0,
    m22: init.d ?? 1,
    m31: init.e ?? 0,
    m32: init.f ?? 0
  } satisfies Matrix3x2;
}

function cornerOf(radius: CornerRadius) {
  const isNumber = typeof radius === "number";
  return isNumber ? {
    x: radius,
    y: radius
  } : {
    x: radius.x ?? 0,
    y: radius.y ?? 0
  };
}

// The rule of border-radius: one to four values, top left first.
/** The four corners of a rounded rectangle. */
export function cornersOf(radii: CornerRadius | CornerRadius[]) {
  const list = Array.isArray(radii) ? radii : [radii];
  const [first = 0, second = first, third = first, fourth = second] = list;
  return [first, second, third, fourth].map(cornerOf);
}

// Radii that would overlap are scaled down together, as the platform does.
/** The corners scaled down to fit the rectangle. */
export function fittedCorners({ corners, width, height }: {
  corners: Corner[];
  width: number;
  height: number;
}) {
  const [topLeft, topRight, bottomRight, bottomLeft] = corners;
  const ratios = [
    width / ((topLeft?.x ?? 0) + (topRight?.x ?? 0)),
    width / ((bottomLeft?.x ?? 0) + (bottomRight?.x ?? 0)),
    height / ((topLeft?.y ?? 0) + (bottomLeft?.y ?? 0)),
    height / ((topRight?.y ?? 0) + (bottomRight?.y ?? 0))
  ];
  const scale = Math.min(1, ...ratios.filter(Number.isFinite));
  return corners.map(corner => ({
    x: corner.x * scale,
    y: corner.y * scale
  }));
}
