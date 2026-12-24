import { type PathCommand, PathCommandKind, type Point } from "#src/css/parse/math/path-scanner.js";

// A path as the points along it, close enough together that the lines between
// them are the curve to the eye. Every curve is cut in as many pieces whatever
// its size, so that one shape at two sizes has the same points in the same order.

const PIECES = 16;
const PIECES_PER_QUARTER = 12;
const FULL_TURN = 2 * Math.PI;
const QUARTERS = 4;
const DEGREES_PER_HALF_TURN = 180;
const CUBIC = 3;

/** A point of a route; `isJump` where the path starts anew there without a line. */
export interface RoutePoint extends Point {
  readonly isJump: boolean;
}

function fractions(count: number) {
  return Array.from({ length: count }, (_unused, i) => (i + 1) / count);
}

function cubicPoints({ from, command }: {
  from: Point;
  command: Extract<PathCommand, { kind: typeof PathCommandKind.CUBIC }>;
}) {
  return fractions(PIECES).map(time => {
    const rest = 1 - time;
    const [first, second, third, last] = [rest ** CUBIC, CUBIC * rest ** 2 * time, CUBIC * rest * time ** 2, time ** CUBIC];
    return {
      x: first * from.x + second * command.x1 + third * command.x2 + last * command.x,
      y: first * from.y + second * command.y1 + third * command.y2 + last * command.y
    } satisfies Point;
  });
}

function quadraticPoints({ from, command }: {
  from: Point;
  command: Extract<PathCommand, { kind: typeof PathCommandKind.QUADRATIC }>;
}) {
  return fractions(PIECES).map(time => {
    const rest = 1 - time;
    return {
      x: rest ** 2 * from.x + 2 * rest * time * command.x1 + time ** 2 * command.x,
      y: rest ** 2 * from.y + 2 * rest * time * command.y1 + time ** 2 * command.y
    } satisfies Point;
  });
}

// An SVG arc by its center (the SVG 2 implementation notes, B.2.4).
function arcPoints({ from, command }: {
  from: Point;
  command: Extract<PathCommand, { kind: typeof PathCommandKind.ARC }>;
}) {
  const { radiusX, radiusY, isLarge, isSweep } = command;
  const isLine = radiusX === 0 || radiusY === 0;
  if (isLine) {
    return [command];
  }

  const slant = command.rotation / DEGREES_PER_HALF_TURN * Math.PI;
  const [cosine, sine] = [Math.cos(slant), Math.sin(slant)];
  const halfX = (from.x - command.x) / 2;
  const halfY = (from.y - command.y) / 2;
  const x = cosine * halfX + sine * halfY;
  const y = cosine * halfY - sine * halfX;
  const grown = Math.sqrt(Math.max(1, (x / radiusX) ** 2 + (y / radiusY) ** 2));
  const [toX, toY] = [Math.abs(radiusX) * grown, Math.abs(radiusY) * grown];
  const spread = (toX * y) ** 2 + (toY * x) ** 2;
  const reach = Math.sqrt(Math.max(0, ((toX * toY) ** 2 - spread) / spread)) * (isLarge === isSweep ? -1 : 1);
  const centerX = reach * toX * y / toY;
  const centerY = -reach * toY * x / toX;
  const start = Math.atan2((y - centerY) / toY, (x - centerX) / toX);
  const end = Math.atan2((-y - centerY) / toY, (-x - centerX) / toX);
  const turned = (end - start) % FULL_TURN;
  const isAgainst = isSweep ? turned < 0 : turned > 0;
  const sweep = isAgainst ? turned + (isSweep ? FULL_TURN : -FULL_TURN) : turned;
  const count = Math.max(1, Math.ceil(Math.abs(sweep) / FULL_TURN * QUARTERS * PIECES_PER_QUARTER));
  return fractions(count).map(time => {
    const angle = start + sweep * time;
    const alongX = toX * Math.cos(angle) + centerX;
    const alongY = toY * Math.sin(angle) + centerY;
    return {
      x: cosine * alongX - sine * alongY + (from.x + command.x) / 2,
      y: sine * alongX + cosine * alongY + (from.y + command.y) / 2
    } satisfies Point;
  });
}

function pointsOf({ from, start, command }: {
  from: Point;
  start: Point;
  command: PathCommand;
}) {
  switch (command.kind) {
    case PathCommandKind.CUBIC:
      return cubicPoints({
        from,
        command
      });
    case PathCommandKind.QUADRATIC:
      return quadraticPoints({
        from,
        command
      });
    case PathCommandKind.ARC:
      return arcPoints({
        from,
        command
      });
    case PathCommandKind.CLOSE:
      return [start];
    case PathCommandKind.MOVE:
    case PathCommandKind.LINE:
      return [command];
  }
}

/** The points along a path's commands. */
export function routePoints(commands: readonly PathCommand[]) {
  const points: RoutePoint[] = [];
  let start: Point = {
    x: 0,
    y: 0
  };
  let from = start;
  for (const command of commands) {
    const isMove = command.kind === PathCommandKind.MOVE;
    const next = pointsOf({
      from,
      start,
      command
    });
    points.push(
      ...next.map(({ x, y }) => ({
      x,
      y,
      isJump: isMove
    }))
    );
    from = next.at(-1) ?? from;
    start = isMove ? from : start;
  }

  return points;
}
