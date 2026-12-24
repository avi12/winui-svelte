import { StepKind } from "./solid-steps.ts";
import type { RotateStep, ScaleStep, SizedLength, SolidStep, TranslateStep } from "./solid-steps.ts";
import type { Axes } from "./matrix.ts";

// A list as one move, one turn and one scale, which are the properties WinUI's
// transitions animate: only the order translate, rotate, scale is one.

/** One move, one turn and one scale, each only where the list has it. */
export interface ImplicitSteps {
  readonly translate: TranslateStep | null;
  readonly rotate: RotateStep | null;
  readonly scale: ScaleStep | null;
}

const RANKS: ReadonlyMap<StepKind, number> = new Map([
  [StepKind.TRANSLATE, 0],
  [StepKind.ROTATE, 1],
  [StepKind.SCALE, 2]
]);
const DEGREES_PER_HALF_TURN = 180;

interface Quaternion extends Axes {
  /** The cosine of half the turn. */
  readonly real: number;
}

function quaternionOf({ axis, degrees }: RotateStep) {
  const half = degrees / DEGREES_PER_HALF_TURN * Math.PI / 2;
  const length = Math.hypot(axis.x, axis.y, axis.z) || 1;
  const sine = Math.sin(half) / length;
  return {
    x: axis.x * sine,
    y: axis.y * sine,
    z: axis.z * sine,
    real: Math.cos(half)
  } satisfies Quaternion;
}

function isSameAxis({ first, second }: {
  first: Axes;
  second: Axes;
}) {
  return first.x === second.x && first.y === second.y && first.z === second.z;
}

// Two turns, `inner` acting on the element first, as one about an axis between theirs.
function turnedTogether({ outer, inner }: {
  outer: RotateStep;
  inner: RotateStep;
}) {
  const isOneAxis = isSameAxis({
    first: outer.axis,
    second: inner.axis
  });
  if (isOneAxis) {
    return {
      ...outer,
      degrees: outer.degrees + inner.degrees
    } satisfies RotateStep;
  }

  const first = quaternionOf(outer);
  const second = quaternionOf(inner);
  const real = first.real * second.real - first.x * second.x - first.y * second.y - first.z * second.z;
  const sign = real < 0 ? -1 : 1;
  const axis = {
    x: sign * (first.real * second.x + first.x * second.real + first.y * second.z - first.z * second.y),
    y: sign * (first.real * second.y - first.x * second.z + first.y * second.real + first.z * second.x),
    z: sign * (first.real * second.z + first.x * second.y - first.y * second.x + first.z * second.real)
  };
  const length = Math.hypot(axis.x, axis.y, axis.z);
  return length === 0 ? {
    ...outer,
    degrees: 0
  } satisfies RotateStep : {
    kind: StepKind.ROTATE,
    axis: {
      x: axis.x / length,
      y: axis.y / length,
      z: axis.z / length
    },
    degrees: 2 * Math.atan2(length, Math.abs(real)) / Math.PI * DEGREES_PER_HALF_TURN
  } satisfies RotateStep;
}

function sumOf({ first, second }: {
  first: SizedLength;
  second: SizedLength;
}) {
  return {
    pixels: first.pixels + second.pixels,
    fraction: first.fraction + second.fraction
  } satisfies SizedLength;
}

function movedTogether({ outer, inner }: {
  outer: TranslateStep;
  inner: TranslateStep;
}) {
  return {
    ...outer,
    x: sumOf({
      first: outer.x,
      second: inner.x
    }),
    y: sumOf({
      first: outer.y,
      second: inner.y
    }),
    z: outer.z + inner.z
  } satisfies TranslateStep;
}

function scaledTogether({ outer, inner }: {
  outer: ScaleStep;
  inner: ScaleStep;
}) {
  return {
    ...outer,
    factors: {
      x: outer.factors.x * inner.factors.x,
      y: outer.factors.y * inner.factors.y,
      z: outer.factors.z * inner.factors.z
    }
  } satisfies ScaleStep;
}

function withStep({ steps, step }: {
  steps: ImplicitSteps;
  step: SolidStep;
}) {
  const { translate, rotate, scale } = steps;
  if (step.kind === StepKind.TRANSLATE) {
    return {
      ...steps,
      translate: translate === null ? step : movedTogether({
        outer: translate,
        inner: step
      })
    };
  }

  if (step.kind === StepKind.ROTATE) {
    return {
      ...steps,
      rotate: rotate === null ? step : turnedTogether({
        outer: rotate,
        inner: step
      })
    };
  }

  return step.kind === StepKind.SCALE ? {
    ...steps,
    scale: scale === null ? step : scaledTogether({
      outer: scale,
      inner: step
    })
  } : steps;
}

/** The list as one move, turn and scale, or null where its order or a function of it is not one of those. */
export function implicitSteps(list: readonly SolidStep[]) {
  const ranks = list.map(step => RANKS.get(step.kind));
  const isInOrder = ranks.every((rank, i) => rank !== undefined && (i === 0 || rank >= (ranks[i - 1] ?? 0)));
  if (!isInOrder) {
    return null;
  }

  let steps: ImplicitSteps = {
    translate: null,
    rotate: null,
    scale: null
  };
  for (const step of list) {
    steps = withStep({
      steps,
      step
    });
  }

  return steps;
}
