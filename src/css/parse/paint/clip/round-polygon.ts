import { PathCommandKind } from "#src/css/parse/math/path-scanner.js";
import type { PathCommand, Point } from "#src/css/parse/math/path-scanner.js";

// `polygon(round 8px, ...)`: each vertex cut off by a circle that touches both
// of its sides, never past the middle of either.

// A cut this short is no corner: the sides go on in one line, or turn right back.
const MINIMUM_CUT = 0.001;

function directionFrom({ vertex, other }: {
  vertex: Point;
  other: Point;
}) {
  const length = Math.hypot(other.x - vertex.x, other.y - vertex.y);
  return {
    length,
    x: length === 0 ? 0 : (other.x - vertex.x) / length,
    y: length === 0 ? 0 : (other.y - vertex.y) / length
  };
}

function vertexCommands({ previous, vertex, next, radius }: {
  previous: Point;
  vertex: Point;
  next: Point;
  radius: number;
}) {
  const [back, ahead] = [
    directionFrom({
      vertex,
      other: previous
    }),
    directionFrom({
      vertex,
      other: next
    })
  ];
  const halfAngle = Math.acos(Math.max(-1, Math.min(1, back.x * ahead.x + back.y * ahead.y))) / 2;
  const slope = Math.tan(halfAngle);
  const cut = slope > 0 ? Math.min(radius / slope, back.length / 2, ahead.length / 2) : 0;
  const isStraight = cut < MINIMUM_CUT;
  if (isStraight) {
    return [{
      kind: PathCommandKind.LINE,
      x: vertex.x,
      y: vertex.y
    } as const satisfies PathCommand];
  }

  const turn = back.x * ahead.y - back.y * ahead.x;
  return [
    {
      kind: PathCommandKind.LINE,
      x: vertex.x + back.x * cut,
      y: vertex.y + back.y * cut
    } as const satisfies PathCommand,
    {
      kind: PathCommandKind.ARC,
      radiusX: cut * slope,
      radiusY: cut * slope,
      rotation: 0,
      isLarge: false,
      isSweep: turn < 0,
      x: vertex.x + ahead.x * cut,
      y: vertex.y + ahead.y * cut
    } as const satisfies PathCommand
  ];
}

/** The outline of a polygon with its vertices rounded by `radius`. */
export function roundedPolygon({ points, radius }: {
  points: readonly Point[];
  radius: number;
}) {
  const drawn = points.flatMap((vertex, iVertex) => vertexCommands({
    previous: points.at(iVertex - 1) ?? vertex,
    vertex,
    next: points[(iVertex + 1) % points.length] ?? vertex,
    radius
  }));
  const [first, ...rest] = drawn;
  const isEmpty = first === undefined;
  return isEmpty ? [] : [
    {
      kind: PathCommandKind.MOVE,
      x: first.x,
      y: first.y
    } as const satisfies PathCommand,
    ...rest,
    { kind: PathCommandKind.CLOSE } as const satisfies PathCommand
  ];
}
