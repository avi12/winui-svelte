import { addVectors, multiplyVectors, PoseField } from "#src/renderer/host/animation/keyframes.js";
import type { Pose, PoseValue, Vector } from "#src/renderer/host/animation/keyframes.js";

// Web Animations' composite operations over the engine's poses: how a keyframe's
// value joins what is underneath it (the control's own value, then the
// animations made before this one).

/** The values of `composite`. */
export const CompositeOperation = {
  REPLACE: "replace",
  ADD: "add",
  ACCUMULATE: "accumulate"
} as const;

/** A name in `CompositeOperation`. */
export type CompositeOperation = typeof CompositeOperation[keyof typeof CompositeOperation];

/** The values of `iterationComposite`. */
export const IterationCompositeOperation = {
  REPLACE: "replace",
  ACCUMULATE: "accumulate"
} as const;

/** A name in `IterationCompositeOperation`. */
export type IterationCompositeOperation = typeof IterationCompositeOperation[keyof typeof IterationCompositeOperation];

const iterationOperations: readonly unknown[] = Object.values(IterationCompositeOperation);

function isIterationCompositeOperation(value: unknown): value is IterationCompositeOperation {
  return iterationOperations.includes(value);
}

/**
 * Reads the `iterationComposite` of an effect, as the web does.
 *
 * @param value - What was given: an operation or nothing, which is `replace`.
 * @returns The operation.
 * @throws {TypeError} For anything else.
 */
export function readIterationComposite(value: unknown) {
  if (value === undefined) {
    return IterationCompositeOperation.REPLACE;
  }

  if (!isIterationCompositeOperation(value)) {
    throw new TypeError(`"${String(value)}" is not an iteration composite operation: use replace or accumulate`);
  }

  return value;
}

/** A keyframe's `composite` that leaves the choice to the effect. */
const AUTO_COMPOSITE = "auto";

const operations: readonly unknown[] = Object.values(CompositeOperation);

function isCompositeOperation(value: unknown): value is CompositeOperation {
  return operations.includes(value);
}

/**
 * Reads the `composite` of an effect or a keyframe, as the web does.
 *
 * @param value - What was given: an operation, `auto` or nothing.
 * @returns The operation, or null for `auto` and nothing.
 * @throws {TypeError} For anything else.
 */
export function readComposite(value: unknown) {
  const isUnset = value == null || value === AUTO_COMPOSITE;
  if (isUnset) {
    return null;
  }

  if (!isCompositeOperation(value)) {
    throw new TypeError(`"${String(value)}" is not a composite operation: use replace, add or accumulate`);
  }

  return value;
}

function unbounded(sum: number) {
  return sum;
}

function notNegative(sum: number) {
  return Math.max(sum, 0);
}

// What a number field may hold once two values are summed. A field that is not
// here (the origin, the dashes) cannot be summed and is replaced.
const numberBounds = new Map<PoseField, (sum: number) => number>([
  [PoseField.OPACITY, sum => Math.min(notNegative(sum), 1)],
  [PoseField.ROTATION, unbounded],
  [PoseField.STROKE_DASH_OFFSET, unbounded],
  [PoseField.MARGIN_LEFT, unbounded],
  [PoseField.MARGIN_TOP, unbounded],
  [PoseField.MARGIN_RIGHT, unbounded],
  [PoseField.MARGIN_BOTTOM, unbounded],
  [PoseField.WIDTH, notNegative],
  [PoseField.HEIGHT, notNegative],
  [PoseField.PADDING_LEFT, notNegative],
  [PoseField.PADDING_TOP, notNegative],
  [PoseField.PADDING_RIGHT, notNegative],
  [PoseField.PADDING_BOTTOM, notNegative],
  [PoseField.BORDER_LEFT, notNegative],
  [PoseField.BORDER_TOP, notNegative],
  [PoseField.BORDER_RIGHT, notNegative],
  [PoseField.BORDER_BOTTOM, notNegative],
  [PoseField.BLUR, notNegative]
]);

// A scale is counted from 1: `accumulate` sums how far each is from it.
// `times` lets one step stand for that many iterations already gone by.
function accumulateScales({ first, second, times = 1 }: {
  first: Vector;
  second: Vector;
  times?: number;
}) {
  return {
    x: second.x + (first.x - 1) * times,
    y: second.y + (first.y - 1) * times,
    z: second.z + (first.z - 1) * times
  };
}

function joinNumbers({ field, under, value, operation }: {
  field: PoseField;
  under: number;
  value: number;
  operation: CompositeOperation;
}) {
  const bound = numberBounds.get(field);
  // A size that is `auto` (NaN) has nothing to add to.
  const isSummable = bound !== undefined && Number.isFinite(under);
  if (!isSummable) {
    return value;
  }

  // Adding a blur is a second Gaussian blur after the first, not a wider radius.
  const isStackedBlur = field === PoseField.BLUR && operation === CompositeOperation.ADD;
  return isStackedBlur ? Math.hypot(under, value) : bound(under + value);
}

function joinValues({ field, under, value, operation }: {
  field: PoseField;
  under: PoseValue | undefined;
  value: PoseValue;
  operation: CompositeOperation;
}) {
  const isNumbers = typeof under === "number" && typeof value === "number";
  if (isNumbers) {
    return joinNumbers({
      field,
      under,
      value,
      operation
    });
  }

  const isVectors = typeof under === "object" && typeof value === "object";
  if (!isVectors) {
    return value;
  }

  const vectors = {
    first: under,
    second: value
  };
  const isTranslation = field === PoseField.TRANSLATION;
  if (isTranslation) {
    return addVectors(vectors);
  }

  const isScale = field === PoseField.SCALE;
  if (!isScale) {
    return value;
  }

  return operation === CompositeOperation.ADD ? multiplyVectors(vectors) : accumulateScales(vectors);
}

/**
 * A keyframe's pose over what is underneath it.
 *
 * @param options - The underlying values, the keyframe's pose and the operation.
 * @returns The fields the keyframe sets, joined with the underlying ones.
 */
export function compositePose({ underlying, pose, operation }: {
  underlying: Pose;
  pose: Pose;
  operation: CompositeOperation;
}) {
  const isReplacing = operation === CompositeOperation.REPLACE;
  if (isReplacing) {
    return pose;
  }

  const joined: Pose = {};
  for (const field of Object.values(PoseField)) {
    const value = pose[field];
    const isSet = value !== undefined;
    if (isSet) {
      joined[field] = joinValues({
        field,
        under: underlying[field],
        value,
        operation
      });
    }
  }

  return joined;
}

function scaleVector({ vector, times }: {
  vector: Vector;
  times: number;
}) {
  return {
    x: vector.x * times,
    y: vector.y * times,
    z: vector.z * times
  };
}

function accumulateValue({ field, last, value, times }: {
  field: PoseField;
  last: PoseValue | undefined;
  value: PoseValue;
  times: number;
}) {
  const isNumbers = typeof last === "number" && typeof value === "number";
  if (isNumbers) {
    const bound = numberBounds.get(field);
    const isSummable = bound !== undefined && Number.isFinite(last) && Number.isFinite(value);
    return isSummable ? bound(value + last * times) : value;
  }

  const isVectors = typeof last === "object" && typeof value === "object";
  if (!isVectors) {
    return value;
  }

  const isScale = field === PoseField.SCALE;
  if (isScale) {
    return accumulateScales({
      first: last,
      second: value,
      times
    });
  }

  const isTranslation = field === PoseField.TRANSLATION;
  return isTranslation ? addVectors({
    first: scaleVector({
      vector: last,
      times
    }),
    second: value
  }) : value;
}

/**
 * A keyframe's pose with the final keyframe's added once for every iteration
 * gone by, for `iterationComposite: "accumulate"`.
 *
 * @param options - The pose, the final keyframe's pose and the iterations gone by.
 * @returns The pose of this iteration.
 */
export function accumulatePose({ pose, final, times }: {
  pose: Pose;
  final: Pose;
  times: number;
}) {
  const accumulated: Pose = {};
  for (const field of Object.values(PoseField)) {
    const value = pose[field];
    const isSet = value !== undefined;
    if (isSet) {
      accumulated[field] = accumulateValue({
        field,
        last: final[field],
        value,
        times
      });
    }
  }

  return accumulated;
}
