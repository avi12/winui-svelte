import { PathCommandKind } from "#src/css/parse/math/path-scanner.js";
import type { PathCommand, Point } from "#src/css/parse/math/path-scanner.js";

// The corners of a box: `corner-shape` and a radius give each its curve, a
// superellipse of exponent 2^k between the points where the sides end. A
// positive k bulges towards the box's corner (1 is a circle, 2 a squircle), 0
// is a straight cut, and a negative k is the same curve turned inwards.

/** A corner's horizontal and vertical radius. */
export interface CornerRadius {
  readonly x: number;
  readonly y: number;
}

/** The curvature `round` stands for, what every corner has unless `corner-shape` says otherwise. */
export const ROUND_CURVATURE = 1;
/** From here on a corner is square, and below its negative a notch: the exponent draws a right angle. */
export const SHARP_CURVATURE = 8;

const SEGMENTS = 16;
const QUARTER_TURN = Math.PI / 2;
const EXPONENT_BASE = 2;

interface Corner {
  /** Where the side before the corner ends, clockwise. */
  readonly start: Point;
  /** The corner of the box itself. */
  readonly outer: Point;
  /** Where the side after the corner begins. */
  readonly end: Point;
  readonly radius: CornerRadius;
  readonly curvature: number;
}

function lineTo({ x, y }: Point) {
  return {
    kind: PathCommandKind.LINE,
    x,
    y
  } as const satisfies PathCommand;
}

// A point of the curve: from `center`, the way to `start` and to `end` in the shares the superellipse gives.
function curvePoint({ center, start, end, share }: {
  center: Point;
  start: Point;
  end: Point;
  share: {
    start: number;
    end: number;
  };
}) {
  return {
    x: center.x + (start.x - center.x) * share.start + (end.x - center.x) * share.end,
    y: center.y + (start.y - center.y) * share.start + (end.y - center.y) * share.end
  };
}

function cornerCommands({ start, outer, end, radius, curvature }: Corner) {
  const isSquare = radius.x === 0 || radius.y === 0 || curvature >= SHARP_CURVATURE;
  if (isSquare) {
    return [lineTo(outer), lineTo(end)];
  }

  const isCircular = Math.abs(curvature) === ROUND_CURVATURE;
  if (isCircular) {
    return [{
      kind: PathCommandKind.ARC,
      radiusX: radius.x,
      radiusY: radius.y,
      rotation: 0,
      isLarge: false,
      isSweep: curvature > 0,
      x: end.x,
      y: end.y
    } as const satisfies PathCommand];
  }

  const inner = {
    x: start.x + end.x - outer.x,
    y: start.y + end.y - outer.y
  };
  const isNotch = curvature <= -SHARP_CURVATURE;
  if (isNotch) {
    return [lineTo(inner), lineTo(end)];
  }

  const isBevel = curvature === 0;
  if (isBevel) {
    return [lineTo(end)];
  }

  const power = 2 / EXPONENT_BASE ** Math.abs(curvature);
  return Array.from({ length: SEGMENTS }, (_unused, iSegment) => {
    const isLast = iSegment === SEGMENTS - 1;
    const angle = (iSegment + 1) / SEGMENTS * QUARTER_TURN;
    return lineTo(
             isLast ? end : curvePoint({
      center: curvature > 0 ? inner : outer,
      start,
      end,
      share: {
        start: Math.cos(angle) ** power,
        end: Math.sin(angle) ** power
      }
    })
           );
  });
}

/**
 * The radii made to fit the box: where two of one side add up to more than
 * it, CSS shrinks every radius by the same factor.
 */
export function fittedRadii({ radii, width, height }: {
  radii: readonly CornerRadius[];
  width: number;
  height: number;
}) {
  const [topLeft, topRight, bottomRight, bottomLeft] = radii;
  const sides = [
    [width, (topLeft?.x ?? 0) + (topRight?.x ?? 0)],
    [width, (bottomLeft?.x ?? 0) + (bottomRight?.x ?? 0)],
    [height, (topLeft?.y ?? 0) + (bottomLeft?.y ?? 0)],
    [height, (topRight?.y ?? 0) + (bottomRight?.y ?? 0)]
  ] as const;
  const factor = Math.min(1, ...sides.map(([side, needed]) => needed > 0 ? side / needed : 1));
  return radii.map(({ x, y }) => ({
    x: x * factor,
    y: y * factor
  }));
}

/** The outline of a box whose corners, from the top left clockwise, have these radii and curvatures. */
export function boxOutline({ x, y, width, height, radii, curvatures }: {
  x: number;
  y: number;
  width: number;
  height: number;
  radii: readonly CornerRadius[];
  curvatures: readonly number[];
}) {
  const [right, bottom] = [x + width, y + height];
  const outers: readonly Point[] = [
    {
      x,
      y
    },
    {
      x: right,
      y
    },
    {
      x: right,
      y: bottom
    },
    {
      x,
      y: bottom
    }
  ];
  // Clockwise, a corner is entered along one side and left along the next: up and right, right and down, and so on
  const directions = [
    [0, 1, 1, 0],
    [-1, 0, 0, 1],
    [0, -1, -1, 0],
    [1, 0, 0, -1]
  ] as const;
  const corners = outers.map((outer, iCorner) => {
    const radius = radii[iCorner] ?? {
      x: 0,
      y: 0
    };
    const [inX, inY, outX, outY] = directions[iCorner] ?? [0, 0, 0, 0];
    return {
      outer,
      radius,
      curvature: curvatures[iCorner] ?? ROUND_CURVATURE,
      start: {
        x: outer.x + inX * radius.x,
        y: outer.y + inY * radius.y
      },
      end: {
        x: outer.x + outX * radius.x,
        y: outer.y + outY * radius.y
      }
    } satisfies Corner;
  });
  const [first] = corners;
  return [
    {
      kind: PathCommandKind.MOVE,
      x: first?.start.x ?? x,
      y: first?.start.y ?? y
    } as const satisfies PathCommand,
    ...corners.flatMap(corner => [lineTo(corner.start), ...cornerCommands(corner)]),
    { kind: PathCommandKind.CLOSE } as const satisfies PathCommand
  ];
}
