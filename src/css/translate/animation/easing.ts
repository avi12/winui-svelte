import { parseNumber, parsePercent, splitCommas, splitWords } from "#src/css/parse/math/values.js";

/** The easing curves. */
export const EasingCurveKind = {
  BEZIER: "bezier",
  STEPS: "steps",
  POINTS: "points"
} as const;

/** The easing curves. */
export type EasingCurveKind = (typeof EasingCurveKind)[keyof typeof EasingCurveKind];


// Where a `steps()` easing jumps within each interval.
const StepJump = {
  START: "start",
  END: "end",
  NONE: "none",
  BOTH: "both"
} as const;

type StepJump = (typeof StepJump)[keyof typeof StepJump];

/** A `cubic-bezier()` timing function: WinUI's KeySpline takes its two control points. */
export interface BezierEasing {
  kind: typeof EasingCurveKind.BEZIER;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

/** A `steps()` timing function: WinUI has discrete key frames, one per step. */
export interface StepsEasing {
  kind: typeof EasingCurveKind.STEPS;
  count: number;
  jump: StepJump;
}

/** A `linear()` timing function: straight lines between points, each a time and how far along the interval is then. */
export interface PointsEasing {
  kind: typeof EasingCurveKind.POINTS;
  points: readonly {
    readonly input: number;
    readonly output: number;
  }[];
}

/** A CSS timing function, as data. */
export type Easing = BezierEasing | StepsEasing | PointsEasing;

const STEPS_PATTERN = /^steps\((.*)\)$/isu;
const BEZIER_PATTERN = /^cubic-bezier\((.*)\)$/isu;
const LINEAR_PATTERN = /^linear\((.*)\)$/isu;
const BEZIER_ARGUMENTS = 4;
const MAX_STEP_ARGUMENTS = 2;
const MIN_NONE_STEPS = 2;
const JUMP_TERMS = new Map<string, StepJump>([
  ["start", StepJump.START],
  ["jump-start", StepJump.START],
  ["end", StepJump.END],
  ["jump-end", StepJump.END],
  ["jump-none", StepJump.NONE],
  ["jump-both", StepJump.BOTH]
]);

function bezier(values: readonly [number, number, number, number]) {
  const [firstX, firstY, secondX, secondY] = values;
  return {
    kind: EasingCurveKind.BEZIER,
    x1: firstX,
    y1: firstY,
    x2: secondX,
    y2: secondY
  } satisfies BezierEasing;
}

/** CSS's `linear`. */
export const LINEAR = bezier([0, 0, 1, 1]);

// The keywords that are cubic-bezier() in CSS's own spelling, read as that.
const BEZIER_KEYWORDS = new Map([
  ["ease", "0.25, 0.1, 0.25, 1"],
  ["ease-in", "0.42, 0, 1, 1"],
  ["ease-out", "0, 0, 0.58, 1"],
  ["ease-in-out", "0.42, 0, 0.58, 1"]
]);
const STEP_KEYWORDS = new Map<string, StepJump>([
  ["step-start", StepJump.START],
  ["step-end", StepJump.END]
]);

function parseBezier(argumentsText: string) {
  const numbers = splitCommas(argumentsText).map(argument => parseNumber(argument.trim()));
  const values = numbers.filter(value => value !== null);
  const [startX = 0, startY = 0, endX = 0, endY = 0] = values;
  const isComplete = numbers.length === BEZIER_ARGUMENTS && values.length === BEZIER_ARGUMENTS;
  const isXInRange = isComplete && startX >= 0 && startX <= 1 && endX >= 0 && endX <= 1;
  return isXInRange ? bezier([startX, startY, endX, endY]) : null;
}

function parseSteps(argumentsText: string) {
  const items = splitCommas(argumentsText).map(argument => argument.trim());
  const [countText = "", jumpText] = items;
  const count = parseNumber(countText);
  const jump = jumpText === undefined ? StepJump.END : JUMP_TERMS.get(jumpText.toLowerCase());
  const minimum = jump === StepJump.NONE ? MIN_NONE_STEPS : 1;
  const isCountValid = count !== null && Number.isInteger(count) && count >= minimum;
  const isStepsRead = isCountValid && jump !== undefined && items.length <= MAX_STEP_ARGUMENTS;
  return isStepsRead ? {
    kind: EasingCurveKind.STEPS,
    count,
    jump
  } satisfies StepsEasing : null;
}

interface WrittenPoint {
  readonly input: number | null;
  readonly output: number;
}

// `0.5`, `0.5 25%` or `0.5 25% 75%`: a value and the times it is at.
function writtenPoints(argument: string) {
  const words = splitWords(argument);
  const [output, ...rest] = words.map(parseNumber).filter(value => value !== null);
  const inputs = words.map(parsePercent).filter(value => value !== null);
  const isReadable = output !== undefined && rest.length === 0 && inputs.length + 1 === words.length && inputs.length <= 2;
  if (!isReadable) {
    return null;
  }

  return (inputs.length === 0 ? [null] : inputs).map(input => ({
    input,
    output
  } satisfies WrittenPoint));
}

// The times left out: the first is 0, the last 1, those between spread evenly, and none is before an earlier one.
function parsePoints(argumentsText: string) {
  const items = splitCommas(argumentsText).map(writtenPoints);
  const written = items.filter(item => item !== null).flat();
  const isReadable = !items.includes(null) && written.length > 1;
  if (!isReadable) {
    return null;
  }

  const inputs = written.map(({ input }, i) => input ?? (i === 0 ? 0 : null));
  inputs[inputs.length - 1] ??= Math.max(1, ...inputs.filter(input => input !== null));
  let latest = 0;
  const points = written.map(({ output }, i) => {
    const iNext = inputs.findIndex((input, iInput) => iInput >= i && input !== null);
    const next = inputs[iNext] ?? 1;
    latest = Math.max(latest, latest + (next - latest) / (iNext - i + 1));
    inputs[i] = latest;
    return {
      input: latest,
      output
    };
  });
  return {
    kind: EasingCurveKind.POINTS,
    points
  } satisfies PointsEasing;
}

/** A timing function (a keyword, `cubic-bezier()`, `steps()` or `linear()`), or null when it is none of them. */
export function parseEasing(text: string) {
  const lower = text.trim().toLowerCase();
  const isLinearKeyword = lower === "linear";
  if (isLinearKeyword) {
    return LINEAR;
  }

  const keywordArguments = BEZIER_KEYWORDS.get(lower);
  const stepJump = STEP_KEYWORDS.get(lower);
  const bezierArguments = BEZIER_PATTERN.exec(lower)?.[1] ?? keywordArguments;
  const hasBezier = bezierArguments !== undefined;
  if (hasBezier) {
    return parseBezier(bezierArguments);
  }

  const hasStepKeyword = stepJump !== undefined;
  if (hasStepKeyword) {
    return {
      kind: EasingCurveKind.STEPS,
      count: 1,
      jump: stepJump
    } satisfies StepsEasing;
  }

  const points = LINEAR_PATTERN.exec(lower)?.[1];
  const hasPoints = points !== undefined;
  if (hasPoints) {
    return parsePoints(points);
  }

  const stepsArguments = STEPS_PATTERN.exec(lower)?.[1];
  return stepsArguments === undefined ? null : parseSteps(stepsArguments);
}

const STEP_MIRROR = new Map<StepJump, StepJump>([
  [StepJump.START, StepJump.END],
  [StepJump.END, StepJump.START],
  [StepJump.NONE, StepJump.NONE],
  [StepJump.BOTH, StepJump.BOTH]
]);

/** The easing of the same interval played backwards, as a reversed animation direction asks. */
export function mirrorEasing(easing: Easing) {
  const isSteps = easing.kind === EasingCurveKind.STEPS;
  if (isSteps) {
    return {
      ...easing,
      jump: STEP_MIRROR.get(easing.jump) ?? easing.jump
    } satisfies StepsEasing;
  }

  const isPoints = easing.kind === EasingCurveKind.POINTS;
  if (isPoints) {
    return {
      ...easing,
      points: easing.points.map(({ input, output }) => ({
        input: 1 - input,
        output: 1 - output
      })).toReversed()
    } satisfies PointsEasing;
  }

  return bezier([1 - easing.x2, 1 - easing.y2, 1 - easing.x1, 1 - easing.y1]);
}

/** Whether the easing is the straight line, which needs no KeySpline. */
export function isLinear(easing: Easing) {
  const isStraight = easing.kind === EasingCurveKind.BEZIER && easing.x1 === 0 && easing.y1 === 0 && easing.x2 === 1 && easing.y2 === 1;
  return isStraight;
}

/**
 * The output of a `steps()` easing in each of its intervals, as fractions of the
 * way from the first value to the last: what the discrete key frames hold.
 */
export function stepLevels(easing: StepsEasing) {
  const { count, jump } = easing;
  const level = new Map<StepJump, (i: number) => number>([
    [StepJump.START, i => (i + 1) / count],
    [StepJump.NONE, i => i / (count - 1)],
    [StepJump.BOTH, i => (i + 1) / (count + 1)],
    [StepJump.END, i => i / count]
  ]).get(jump);
  return Array.from({ length: count }, (_, i) => level?.(i) ?? 0);
}

/** Every timing function keyword CSS spells, `linear` included. */
export function easingKeywords() {
  return ["linear", ...BEZIER_KEYWORDS.keys(), ...STEP_KEYWORDS.keys()];
}
