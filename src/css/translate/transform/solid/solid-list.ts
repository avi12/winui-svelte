import { AXES, perspectiveStep, planeMatrix, resolvedLength, rotateStep, scaleStep, skewStep, solidMatrix, StepKind, translateStep, turnAbout } from "./solid-steps.ts";
import type { SolidStep } from "./solid-steps.ts";
import { IDENTITY, multiplied, rotationMatrix, scaleMatrix, translationMatrix } from "./matrix.ts";
import { FUNCTION } from "#src/css/translate/transform/transform-functions.js";
import { splitCommas, splitWords } from "#src/css/parse/math/values.js";
import type { ElementSize } from "#src/css/translate/transform/transform-origin.js";

// A `transform` list read function by function, three-dimensional ones and
// percentages of the element's size included, and the one matrix it comes to.

const MATRIX_VALUES = 6;
const SOLID_MATRIX_VALUES = 16;
const PLANE_VALUES = 2;
const SPACE_VALUES = 3;
const TURN_VALUES = 4;
const NONE = "none";

/** A function a list may hold: how many arguments it takes, what they are and the step it is. */
interface StepSpec {
  readonly min: number;
  readonly max: number;
  readonly what: string;
  read(args: readonly string[]): SolidStep | null;
}

const LENGTHS = "lengths in px or percentages";
const FACTORS = "numbers or percentages";
const ANGLES = "angles in deg";

function turning(name: string) {
  return {
    min: 1,
    max: 1,
    what: ANGLES,
    read: ([angle = ""]) => rotateStep({
      axis: AXES.get(name),
      angle
    })
  } satisfies StepSpec;
}

function one({ what, read }: Pick<StepSpec, "what" | "read">) {
  return {
    min: 1,
    max: 1,
    what,
    read
  } satisfies StepSpec;
}

const STEPS = new Map<string, StepSpec>([
  ["translate", {
    min: 1,
    max: PLANE_VALUES,
    what: LENGTHS,
    read: translateStep
  }],
  ["translate3d", {
    min: SPACE_VALUES,
    max: SPACE_VALUES,
    what: `${LENGTHS}, the third in px`,
    read: translateStep
  }],
  ["translatex", one({
    what: LENGTHS,
    read: ([x = ""]) => translateStep([x])
  })],
  ["translatey", one({
    what: LENGTHS,
    read: ([y = ""]) => translateStep(["0", y])
  })],
  ["translatez", one({
    what: "a length in px",
    read: ([depth = ""]) => translateStep(["0", "0", depth])
  })],
  ["scale", {
    min: 1,
    max: PLANE_VALUES,
    what: FACTORS,
    read: scaleStep
  }],
  ["scale3d", {
    min: SPACE_VALUES,
    max: SPACE_VALUES,
    what: FACTORS,
    read: scaleStep
  }],
  ["scalex", one({
    what: FACTORS,
    read: ([x = ""]) => scaleStep([x, "1"])
  })],
  ["scaley", one({
    what: FACTORS,
    read: ([y = ""]) => scaleStep(["1", y])
  })],
  ["scalez", one({
    what: FACTORS,
    read: ([depth = ""]) => scaleStep(["1", "1", depth])
  })],
  ["rotate", turning("z")],
  ["rotatex", turning("x")],
  ["rotatey", turning("y")],
  ["rotatez", turning("z")],
  ["rotate3d", {
    min: TURN_VALUES,
    max: TURN_VALUES,
    what: "three numbers and an angle in deg",
    read: turnAbout
  }],
  ["skew", {
    min: 1,
    max: PLANE_VALUES,
    what: ANGLES,
    read: skewStep
  }],
  ["skewx", one({
    what: ANGLES,
    read: ([x = ""]) => skewStep([x])
  })],
  ["skewy", one({
    what: ANGLES,
    read: ([y = ""]) => skewStep(["0deg", y])
  })],
  ["perspective", one({
    what: "a distance in px or none",
    read: perspectiveStep
  })],
  ["matrix", {
    min: MATRIX_VALUES,
    max: MATRIX_VALUES,
    what: "numbers",
    read: planeMatrix
  }],
  ["matrix3d", {
    min: SOLID_MATRIX_VALUES,
    max: SOLID_MATRIX_VALUES,
    what: "numbers",
    read: solidMatrix
  }]
]);

/** What reading a list gives: its steps, or what is wrong with it. */
type SolidList =
  | {
    readonly isValid: true;
    readonly steps: readonly SolidStep[];
  }
  | {
    readonly isValid: false;
    readonly problem: string;
  };

function readStep(word: string) {
  const call = FUNCTION.exec(word);
  const name = (call?.[1] ?? "").toLowerCase();
  const spec = STEPS.get(name);
  const isUnknown = spec === undefined;
  if (isUnknown) {
    return `${word} is no transform function`;
  }

  const args = splitCommas(call?.[2] ?? "").map(argument => argument.trim());
  const isCountValid = args.length >= spec.min && args.length <= spec.max;
  const step = isCountValid ? spec.read(args) : null;
  const counts = spec.min === spec.max ? String(spec.min) : `${spec.min} or ${spec.max}`;
  return step ?? `${name}() takes ${counts} argument(s), ${spec.what}; found "${args.join(", ")}"`;
}

/** Reads a `transform` list, `none` being an empty one. */
export function parseSolidList(value: string) {
  const words = splitWords(value);
  const isNone = words.length === 1 && words[0]?.toLowerCase() === NONE;
  const read = isNone ? [] : words.map(readStep);
  const problem = read.find(each => typeof each === "string");
  const hasProblem = problem !== undefined;
  return hasProblem ? {
    isValid: false,
    problem
  } satisfies SolidList : {
    isValid: true,
    steps: read.filter(each => typeof each !== "string")
  } satisfies SolidList;
}

function stepMatrix({ step, size }: {
  step: SolidStep;
  size: ElementSize;
}) {
  switch (step.kind) {
    case StepKind.TRANSLATE:
      return translationMatrix({
        x: resolvedLength({
          length: step.x,
          whole: size.width
        }),
        y: resolvedLength({
          length: step.y,
          whole: size.height
        }),
        z: step.z
      });
    case StepKind.ROTATE:
      return rotationMatrix(step);
    case StepKind.SCALE:
      return scaleMatrix(step.factors);
    case StepKind.MATRIX:
      return step.matrix;
  }
}

/** The matrix of a list on an element of this size; the last function acts on the element first, as in CSS. */
export function listMatrix({ steps, size }: {
  steps: readonly SolidStep[];
  size: ElementSize;
}) {
  let matrix = IDENTITY;
  for (const step of steps.toReversed()) {
    matrix = multiplied({
      first: matrix,
      second: stepMatrix({
        step,
        size
      })
    });
  }

  return matrix;
}
