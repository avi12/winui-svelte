import type { Expansion, ExpansionInput } from "#src/css/translate/engine/property-kit.js";
import { curvatureOf } from "./corner-shape-properties.ts";
import { CORNERS } from "#src/css/translate/layout/box-properties.js";
import { longhand } from "#src/css/translate/shorthand/line-shorthands.js";

// The `corner-*` family: `corner-<which>-shape` is the curve of some corners,
// `corner-<which>` the curve and the radius of the same ones. A window gets
// one `corner-*-shape` and one `border-*-radius` for each corner.

const TOP_LEFT = "top-left";
const TOP_RIGHT = "top-right";
const BOTTOM_RIGHT = "bottom-right";
const BOTTOM_LEFT = "bottom-left";
const SQUARE = "0";
const ROUND = "round";

const GROUPS: readonly (readonly [string, readonly string[]])[] = [
  [TOP_LEFT, [TOP_LEFT]],
  [TOP_RIGHT, [TOP_RIGHT]],
  [BOTTOM_RIGHT, [BOTTOM_RIGHT]],
  [BOTTOM_LEFT, [BOTTOM_LEFT]],
  ["start-start", [TOP_LEFT]],
  ["start-end", [TOP_RIGHT]],
  ["end-end", [BOTTOM_RIGHT]],
  ["end-start", [BOTTOM_LEFT]],
  ["top", [TOP_LEFT, TOP_RIGHT]],
  ["right", [TOP_RIGHT, BOTTOM_RIGHT]],
  ["bottom", [BOTTOM_LEFT, BOTTOM_RIGHT]],
  ["left", [TOP_LEFT, BOTTOM_LEFT]],
  ["block-start", [TOP_LEFT, TOP_RIGHT]],
  ["block-end", [BOTTOM_LEFT, BOTTOM_RIGHT]],
  ["inline-start", [TOP_LEFT, BOTTOM_LEFT]],
  ["inline-end", [TOP_RIGHT, BOTTOM_RIGHT]]
];

function shapeName(corner: string) {
  return `corner-${corner}-shape`;
}

function radiusName(corner: string) {
  return `border-${corner}-radius`;
}

// The value of each corner: one to four values of a whole box, as border-radius takes them, or one for each of a side's two.
function valuesFor({ corners, written, initial }: {
  corners: readonly string[];
  written: readonly string[];
  initial: string;
}) {
  const isWholeBox = corners.length === CORNERS.length;
  const [first = initial, second = first, third = first, fourth = second] = written;
  return isWholeBox ? [first, second, third, fourth] : [first, second];
}

function expandPart({ input: { declaration, reader }, corners, written, initial, nameOf }: {
  input: ExpansionInput;
  corners: readonly string[];
  written: readonly string[];
  initial: string;
  nameOf(corner: string): string;
}) {
  const isTooMany = written.length > corners.length;
  if (isTooMany) {
    reader.expected(corners.length === 1 ? "one value for the corner" : `one to ${corners.length} values`);
    return [];
  }

  const values = valuesFor({
    corners,
    written,
    initial
  });
  return corners.map((corner, iCorner) => longhand({
    declaration,
    property: nameOf(corner),
    value: values[iCorner] ?? initial
  }));
}

function expandShapes(corners: readonly string[]) {
  return (input: ExpansionInput) => expandPart({
    input,
    corners,
    written: input.reader.words,
    initial: ROUND,
    nameOf: shapeName
  });
}

// The shapes and the radii of one shorthand, each back to its first value when it is left out.
function expandCorners(corners: readonly string[]) {
  return (input: ExpansionInput) => {
    const { words } = input.reader;
    return [
      ...expandPart({
        input,
        corners,
        written: words.filter(word => curvatureOf(word) !== null),
        initial: ROUND,
        nameOf: shapeName
      }),
      ...expandPart({
        input,
        corners,
        written: words.filter(word => curvatureOf(word) === null),
        initial: SQUARE,
        nameOf: radiusName
      })
    ];
  };
}

/** The expansions of `corner-shape`, `corner` and every side and corner of theirs. */
export function cornerExpansions() {
  return [
    ["corner-shape", expandShapes(CORNERS)] as const,
    ["corner", expandCorners(CORNERS)] as const,
    ...GROUPS.flatMap(([name, corners]) => [
      [`corner-${name}-shape`, expandShapes(corners)] as const,
      [`corner-${name}`, expandCorners(corners)] as const
    ])
  ] satisfies (readonly [string, Expansion])[];
}
