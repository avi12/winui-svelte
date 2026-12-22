// The synthetic stroke the budget replays, and the numbers it reports: no
// pointer is needed, so a test runs it in a window of its own.

/** A point of a stroke, in device-independent pixels. */
export interface StrokePoint {
  readonly x: number;
  readonly y: number;
}

const CIRCLE_DIAMETER = 600;
const MARGIN = 40;
const SCRIBBLE_TURNS = 3;
const SCRIBBLE_WOBBLE = 0.18;
const WOBBLE_RATE = 7;
const PERCENT = 100;
const MEDIAN = 50;
const TYPICAL_WORST = 95;
const RARE_WORST = 99;

/** The points of a loop: a circle of 600 DIP diameter, then a loose scribble around it, `count` in all. */
export function strokePoints(count: number) {
  const radius = CIRCLE_DIAMETER / 2;
  const center = radius + MARGIN;
  const circle = Math.ceil(count / 2);
  return Array.from({ length: count }, (_point, i) => {
    const isCircle = i < circle;
    const turn = isCircle ? i / circle : SCRIBBLE_TURNS * (i - circle) / Math.max(count - circle, 1);
    const angle = turn * 2 * Math.PI;
    const wobble = isCircle ? 1 : 1 + SCRIBBLE_WOBBLE * Math.sin(angle * WOBBLE_RATE);
    return {
      x: center + radius * wobble * Math.cos(angle),
      y: center + radius * wobble * Math.sin(angle)
    };
  });
}

/** How many of a stroke's points a pointer at one point per `pointMilliseconds` has delivered `elapsed` ms after the press. */
export function pointsDue({ elapsed, pointMilliseconds, count }: {
  elapsed: number;
  pointMilliseconds: number;
  count: number;
}) {
  return Math.min(count, Math.floor(elapsed / pointMilliseconds) + 1);
}

/** The value below which `percent` of the values fall (nearest rank); 0 for none. */
function percentileOf({ values, percent }: {
  values: readonly number[];
  percent: number;
}) {
  const sorted = values.toSorted((first, second) => first - second);
  const rank = Math.ceil(percent / PERCENT * sorted.length) - 1;
  return sorted[Math.max(rank, 0)] ?? 0;
}

/** p50, p95, p99 and the maximum of the values. */
export function summaryOf(values: readonly number[]) {
  return {
    p50: percentileOf({
      values,
      percent: MEDIAN
    }),
    p95: percentileOf({
      values,
      percent: TYPICAL_WORST
    }),
    p99: percentileOf({
      values,
      percent: RARE_WORST
    }),
    max: Math.max(0, ...values)
  };
}
