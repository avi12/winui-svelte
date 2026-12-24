import { type Easing, EasingCurveKind, type PointsEasing, stepLevels } from "./easing.ts";

const SOLVER_STEPS = 24;
const BEZIER_TERMS = 3;

function bezierCoordinate({ first, second, position }: {
  first: number;
  second: number;
  position: number;
}) {
  const rest = 1 - position;
  const weighted = first * rest * rest * position + second * rest * position * position;
  return BEZIER_TERMS * weighted + position * position * position;
}

function solveBezier({ easing, progress }: {
  easing: Easing & { kind: typeof EasingCurveKind.BEZIER };
  progress: number;
}) {
  const { x1, y1, x2, y2 } = easing;
  let low = 0;
  let high = 1;
  for (let i = 0; i < SOLVER_STEPS; i++) {
    const middle = (low + high) / 2;
    const isBefore = bezierCoordinate({
      first: x1,
      second: x2,
      position: middle
    }) < progress;
    low = isBefore ? middle : low;
    high = isBefore ? high : middle;
  }

  return bezierCoordinate({
    first: y1,
    second: y2,
    position: (low + high) / 2
  });
}

// The value of `linear()` at a time, on the line between the points around it.
function onLine({ points, progress }: Pick<PointsEasing, "points"> & {
  progress: number;
}) {
  const iNext = points.findIndex(({ input }) => input > progress);
  const next = points[iNext];
  const before = points[iNext - 1];
  const isEnd = next === undefined || before === undefined;
  if (isEnd) {
    return points.at(-1)?.output ?? progress;
  }

  return before.output + (next.output - before.output) * (progress - before.input) / (next.input - before.input);
}

/** How far along an eased interval is at `progress` of its time, from 0 to 1 (a curve may overshoot). */
export function easedProgress({ easing, progress }: {
  easing: Easing;
  progress: number;
}) {
  const isEdge = progress <= 0 || progress >= 1;
  if (isEdge) {
    return Math.min(Math.max(progress, 0), 1);
  }

  const isBezier = easing.kind === EasingCurveKind.BEZIER;
  if (isBezier) {
    return solveBezier({
      easing,
      progress
    });
  }

  const isLine = easing.kind === EasingCurveKind.POINTS;
  if (isLine) {
    return onLine({
      points: easing.points,
      progress
    });
  }

  const levels = stepLevels(easing);
  const iInterval = Math.min(Math.floor(progress * easing.count), easing.count - 1);
  return levels[iInterval] ?? 0;
}
