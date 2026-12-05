import { addVectors, multiplyVectors, PoseField } from "./keyframes.ts";
import type { Pose, PoseValue, Vector } from "./keyframes.ts";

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
function accumulateScales({ first, second }: {
  first: Vector;
  second: Vector;
}) {
  return {
    x: first.x + second.x - 1,
    y: first.y + second.y - 1,
    z: first.z + second.z - 1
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
