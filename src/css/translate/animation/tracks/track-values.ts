import type { Declaration, SourcePosition } from "#src/css/translate/types.js";

import type { TrackValue } from "#src/css/translate/animation/animation-tracks.js";
import { parseLength, parseNumber, parsePercent } from "#src/css/parse/math/values.js";
import { rotateValues, scaleValues, transformValues, translateValues } from "./transform-values.ts";
import { TrackKind } from "./track-kind.ts";
import { NOTATIONS } from "#src/css/parse/syntax/notation.js";
import { parseColor } from "#src/css/parse/color/colors.js";
import { DISCRETE_MEMBERS, discretePropertyOf, discreteValueOf, discreteWordsOf } from "#src/css/translate/animation/discrete-properties.js";

export { TrackKind } from "./track-kind.ts";
export { identityOf } from "./transform-values.ts";

/** The property that moves an element along its path. */
export const OFFSET_DISTANCE_MEMBER = "offset-distance";

/** What a track of `offset-distance` is named by: no WinUI property, so it is turned into others before it runs. */
export const OFFSET_DISTANCE = "OffsetDistance";

const COLOR_TARGETS = new Map([
  ["background-color", {
    target: "Background",
    brush: "background"
  }],
  ["color", {
    target: "Foreground",
    brush: "foreground"
  }],
  ["border-color", {
    target: "BorderBrush",
    brush: "borderBrush"
  }]
]);

/** Where a problem with no declaration of its own is reported. */
export const NO_POSITION: SourcePosition = {
  line: 1,
  column: 1
};

/** Reports a problem with a keyframe declaration and gives null. */
type Fail = (message: string) => null;

/** What reading a keyframe's declaration needs. */
export interface Reading {
  declaration: Declaration;
  fail: Fail;
}

function doubleValue({ key, target, value }: {
  key: string;
  target: string;
  value: number;
}) {
  return {
    key,
    target,
    kind: TrackKind.DOUBLE,
    value
  } satisfies TrackValue;
}

function opacityValues({ declaration, fail }: Reading) {
  const word = declaration.value.trim();
  const amount = parseNumber(word);
  const isAmount = amount !== null;
  return isAmount ? [doubleValue({
    key: "Opacity",
    target: "Opacity",
    value: amount
  })] : fail(`opacity: expected a number, found "${word}": ${NOTATIONS.alpha.advice}`);
}

// `offset-distance`: a place on the element's path, which the motion path module turns into a move and a turn.
function distanceValues({ declaration, fail }: Reading) {
  const word = declaration.value.trim();
  const share = parsePercent(word);
  const pixels = share === null ? parseLength(word) : 0;
  const isDistance = pixels !== null;
  return isDistance ? [{
    ...doubleValue({
      key: OFFSET_DISTANCE,
      target: OFFSET_DISTANCE,
      value: pixels
    }),
    share: share ?? 0
  }] : fail(`${declaration.property}: expected a length in px or a percentage of the path, found "${word}"`);
}

function sizeValues({ target, reading }: {
  target: string;
  reading: Reading;
}) {
  const { declaration, fail } = reading;
  const word = declaration.value.trim();
  const pixels = parseLength(word);
  const isLength = pixels !== null;
  return isLength ? [doubleValue({
    key: target,
    target,
    value: pixels
  })] : fail(`${declaration.property}: expected a length in px, found "${word}"`);
}

function colorValues({ declaration, fail }: Reading) {
  const spec = COLOR_TARGETS.get(declaration.property);
  const color = parseColor(declaration.value.trim());
  const isReadable = spec !== undefined && color !== null;
  if (!isReadable) {
    return fail(`${declaration.property}: a keyframe color must be written out (hex, rgb(), a name), not "${declaration.value}"`);
  }

  return [{
    key: spec.target,
    target: `${spec.target}.(SolidColorBrush.Color)`,
    kind: TrackKind.COLOR,
    value: color,
    brush: spec.brush
  } satisfies TrackValue];
}

// A keyword property steps: its WinUI member name is the value, and members of one WinUI property share its track.
function discreteValues({ declaration, fail }: Reading) {
  const member = declaration.property;
  const value = discreteValueOf({
    member,
    word: declaration.value
  });
  const property = discretePropertyOf(member);
  const isReadable = value !== undefined && property !== undefined;
  return isReadable ? [{
    key: property,
    target: property,
    kind: TrackKind.DISCRETE,
    value
  } satisfies TrackValue] : fail(`${member}: expected one of ${discreteWordsOf(member).join(", ")}, found "${declaration.value}"`);
}

/** Each animatable property and how its value becomes WinUI values. */
export const VALUES = new Map<string, (reading: Reading) => TrackValue[] | null>([
  ["opacity", opacityValues],
  ["width", reading => sizeValues({
    target: "Width",
    reading
  })],
  ["height", reading => sizeValues({
    target: "Height",
    reading
  })],
  ["transform", transformValues],
  ["translate", translateValues],
  ["scale", scaleValues],
  ["rotate", rotateValues],
  [OFFSET_DISTANCE_MEMBER, distanceValues],
  ["background-color", colorValues],
  ["color", colorValues],
  ["border-color", colorValues],
  ...DISCRETE_MEMBERS.map(member => [member, discreteValues] as const)
]);
