import { type GroupInput, setter } from "#src/css/translate/engine/property-kit.js";
import { ClipKind } from "#src/css/parse/paint/clip-resolve.js";
import type { ClipShape } from "#src/css/parse/paint/clip-shapes.js";
import { ROUND_CURVATURE, SHARP_CURVATURE } from "#src/css/parse/paint/clip/corner-curves.js";
import { parseColor } from "#src/css/parse/color/colors.js";
import { parseLength, parseNumber } from "#src/css/parse/math/values.js";
import { CORNERS } from "#src/css/translate/layout/box-properties.js";
import type { Reader } from "#src/css/parse/syntax/reader.js";

// `corner-shape`: a WinUI corner is round or square, which a CornerRadius says.
// Any other curve is the clip of the element's visual, over a square corner.

const SUPERELLIPSE = /^superellipse\(\s*(\S+)\s*\)$/iu;
const INFINITIES = new Map([
  ["infinity", SHARP_CURVATURE],
  ["-infinity", -SHARP_CURVATURE]
]);
const SQUIRCLE_CURVATURE = 2;
const KEYWORDS = new Map([
  ["round", ROUND_CURVATURE],
  ["squircle", SQUIRCLE_CURVATURE],
  ["square", SHARP_CURVATURE],
  ["bevel", 0],
  ["scoop", -ROUND_CURVATURE],
  ["notch", -SHARP_CURVATURE]
]);
const BORDER_COLOR = "border-color";

/** The members of `corner-shape`, from the top left clockwise. */
export const CORNER_SHAPE_MEMBERS = CORNERS.map(corner => `corner-${corner}-shape`);

/** The curvature a `<corner-shape-value>` stands for: 1 is round, 2 a squircle, 0 a bevel; null for anything else. */
export function curvatureOf(word: string) {
  const lower = word.toLowerCase();
  const keyword = KEYWORDS.get(lower);
  const isKeyword = keyword !== undefined;
  if (isKeyword) {
    return keyword;
  }

  const argument = SUPERELLIPSE.exec(lower)?.[1] ?? "";
  const written = INFINITIES.get(argument) ?? parseNumber(argument);
  return written === null ? null : Math.max(-SHARP_CURVATURE, Math.min(SHARP_CURVATURE, written));
}

function curvatureFrom(reader: Reader | undefined) {
  const isRound = reader === undefined;
  if (isRound) {
    return ROUND_CURVATURE;
  }

  const word = reader.single();
  const curvature = word === null ? null : curvatureOf(word);
  const isUnreadable = word !== null && curvature === null;
  if (isUnreadable) {
    reader.expected(`${[...KEYWORDS.keys()].join(", ")} or superellipse() with a number`);
  }

  return curvature;
}

// The radii `border-radius` gives; its own group reports one that is no length.
function radiiOf(input: GroupInput) {
  return CORNERS.map(corner => parseLength(input.computed.get(`border-${corner}-radius`)?.value.trim() ?? "0") ?? 0);
}

function cornerRadius(radii: readonly number[]) {
  return setter({
    property: "CornerRadius",
    value: radii.join(",")
  });
}

/**
 * What `corner-shape` lowers to: a CornerRadius alone where the corners are
 * round or square, else a square one and the clip shape that cuts them.
 */
export function lowerCornerShape(input: GroupInput) {
  const curvatures = CORNER_SHAPE_MEMBERS.map(member => curvatureFrom(input.readers.get(member)));
  const isRefused = curvatures.includes(null);
  if (isRefused) {
    return null;
  }

  const [firstReader] = CORNER_SHAPE_MEMBERS.flatMap(member => input.readers.get(member) ?? []);
  const known = curvatures.map(curvature => curvature ?? ROUND_CURVATURE);
  const isRound = known.every(curvature => curvature === ROUND_CURVATURE);
  if (isRound) {
    return null;
  }

  const isWholeVariable = input.computed.has("border-radius");
  if (isWholeVariable) {
    firstReader?.error("corner-shape: a var() border-radius is not known when the sheet is built; write the radii in px");
    return null;
  }

  const radii = radiiOf(input);
  const isPlain = known.every(curvature => curvature === ROUND_CURVATURE || curvature === SHARP_CURVATURE);
  if (isPlain) {
    return {
      setters: [cornerRadius(radii.map((radius, iCorner) => known[iCorner] === SHARP_CURVATURE ? 0 : radius))],
      shape: null
    };
  }

  return {
    setters: [cornerRadius(radii.map(() => 0))],
    shape: {
      kind: ClipKind.CORNERS,
      radii,
      curvatures: known,
      border: parseColor(input.computed.get(BORDER_COLOR)?.value ?? "")
    } satisfies ClipShape
  };
}
