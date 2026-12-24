import { DerivedMap } from "#src/runtime/derived-map.js";
import { aboutPoint, IDENTITY, multiplied, perspectiveMatrix } from "./matrix.ts";
import { listMatrix } from "./solid-list.ts";
import type { RotateStep, ScaleStep, SolidStep, TranslateStep } from "./solid-steps.ts";
import { AXIS_SEPARATOR, type ElementSize, resolveTransformOrigin } from "#src/css/translate/transform/transform-origin.js";

// How an element is placed by its matrix: a function list about its
// `transform-origin`, and the `perspective` its children are seen in, about its
// `perspective-origin`. What lies on the element's own plane is where it was.

/** A matrix that follows the element's size. */
export interface SolidPlacement {
  readonly steps: readonly SolidStep[];
  /** `transform-origin`, as the `origin` write spells it. */
  readonly origin: string;
  readonly perspective: {
    readonly distance: number;
    /** `perspective-origin`, spelled the same way. */
    readonly origin: string;
  } | null;
}

/** How the transforms of an element with a hidden back face are placed, on its composition visual. */
export interface VisualPlacement extends SolidPlacement {
  readonly translate: TranslateStep | null;
  readonly rotate: RotateStep | null;
  readonly scale: ScaleStep | null;
  /** What eases a change of the three, or null. */
  readonly transition: {
    readonly durationMs: number;
    readonly delayMs: number;
    readonly easing: string | null;
  } | null;
}

/** The write targets of this module. */
export const SolidTarget = {
  MATRIX: "transform-matrix",
  TRANSLATION: "sized-translation",
  AXIS: "rotation-axis",
  VISUAL: "visual-transform"
} as const;

/** The matrix that places an element of this size. */
export function placedMatrix({ placement, size }: {
  placement: SolidPlacement;
  size: ElementSize;
}) {
  const { steps, origin, perspective } = placement;
  const own = steps.length === 0 ? IDENTITY : aboutPoint({
    inner: listMatrix({
      steps,
      size
    }),
    point: resolveTransformOrigin({
      value: origin,
      ...size
    }).absolute
  });
  const isFlat = perspective === null;
  return isFlat ? own : multiplied({
    first: aboutPoint({
      inner: perspectiveMatrix(perspective.distance),
      point: resolveTransformOrigin({
        value: perspective.origin,
        ...size
      }).absolute
    }),
    second: own
  });
}

// What was lowered, by the text the write carries: the write is a string, and
// the runtime that applies it is the one that lowered it.
const matrices = new DerivedMap<string, SolidPlacement>();
const translations = new DerivedMap<string, TranslateStep>();
const visuals = new DerivedMap<string, VisualPlacement>();

function keeperOf<Value>(kept: Map<string, Value>) {
  return {
    write(value: Value) {
      const text = JSON.stringify(value);
      kept.set(text, value);
      return text;
    },
    read: (text: string) => kept.get(text) ?? null
  };
}

/** The `transform-matrix` write's value and what it stands for. */
export const placementText = keeperOf(matrices);

/** The `sized-translation` write's value and what it stands for. */
export const translationText = keeperOf(translations);

/** The `visual-transform` write's value and what it stands for. */
export const visualText = keeperOf(visuals);

/** The `rotation-axis` write's value: the axis as `x,y,z`. */
export function axisText({ axis }: RotateStep) {
  return [axis.x, axis.y, axis.z].join(AXIS_SEPARATOR);
}
