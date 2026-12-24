import { ClipKind, CORNER_COUNT } from "#src/css/parse/paint/clip-resolve.js";
import { FULL, lengthsOf, minus, ZERO } from "./clip-length.ts";
import type { Length } from "./clip-length.ts";
import { splitSlash, splitWords } from "#src/css/parse/syntax/split.js";

// `inset()`, `rect()` and `xywh()`: the same rounded rectangle, said by its
// distances from the sides, by its edges, or by its corner and its size. All
// three are kept as an inset.

const AUTO = "auto";
const ROUND = /\s+round\s+/iu;
const RECT_EDGES = 4;
const XYWH_LENGTHS = 4;

interface Edges {
  readonly top: Length;
  readonly right: Length;
  readonly bottom: Length;
  readonly left: Length;
}

function failure(reason: string) {
  return {
    isValid: false,
    reason
  } as const;
}

// One to four values, as the edges of a box take them: top, right, bottom, left.
function expandSides(values: readonly Length[]) {
  const [top = ZERO, right = top, bottom = top, left = right] = values;
  return [top, right, bottom, left];
}

function cornersOf(text: string) {
  const lengths = lengthsOf(splitWords(text));
  const hasCornerCount = lengths !== null && lengths.length >= 1 && lengths.length <= CORNER_COUNT;
  return hasCornerCount ? expandSides(lengths) : null;
}

// The shape of these distances from the sides, with the corners after `round`.
function insetOf({ name, edges, roundText }: {
  name: string;
  edges: Edges;
  roundText: string | undefined;
}) {
  const [horizontalText = "", verticalText = horizontalText] = splitSlash(roundText ?? "0");
  const [radiiX, radiiY] = [cornersOf(horizontalText), cornersOf(verticalText)];
  const isRadiusMissing = radiiX === null || radiiY === null;
  if (isRadiusMissing) {
    return failure(`${name}() round takes one to four radii, optionally a slash and one to four more`);
  }

  return {
    isValid: true,
    shape: {
      kind: ClipKind.INSET,
      ...edges,
      radiiX,
      radiiY
    }
  } as const;
}

/** `inset(10px 20px round 4px)`: distances from the sides, inwards. */
export function insetShape(argumentsText: string) {
  const [boxText = "", roundText] = argumentsText.split(ROUND);
  const box = lengthsOf(splitWords(boxText));
  const isBoxValid = box !== null && box.length >= 1 && box.length <= CORNER_COUNT;
  if (!isBoxValid) {
    return failure("inset() takes one to four lengths or percentages, then optionally round and the radii");
  }

  const [top = ZERO, right = ZERO, bottom = ZERO, left = ZERO] = expandSides(box);
  return insetOf({
    name: "inset",
    edges: {
      top,
      right,
      bottom,
      left
    },
    roundText
  });
}

/**
 * `rect(top right bottom left)`: each edge's distance from the top or the left
 * of the box; `auto` is the box's own edge. The old `clip` property writes
 * the same with commas.
 */
export function rectShape(argumentsText: string) {
  const [boxText = "", roundText] = argumentsText.split(ROUND);
  const words = splitWords(boxText.replaceAll(",", " "));
  const edges = lengthsOf(
                  words.map((word, iEdge) => {
    const isFarEdge = iEdge === 1 || iEdge === 2;
    const automatic = isFarEdge ? "100%" : "0";
    return word.toLowerCase() === AUTO ? automatic : word;
  })
                );
  const [top, right, bottom, left] = edges ?? [];
  const isInvalid = words.length !== RECT_EDGES || top === undefined || right === undefined || bottom === undefined || left === undefined;
  if (isInvalid) {
    return failure("rect() takes four edges (lengths, percentages or auto), then optionally round and the radii");
  }

  return insetOf({
    name: "rect",
    edges: {
      top,
      right: minus({
        first: FULL,
        second: right
      }),
      bottom: minus({
        first: FULL,
        second: bottom
      }),
      left
    },
    roundText
  });
}

/** `xywh(x y width height)`: a corner and a size. */
export function xywhShape(argumentsText: string) {
  const [boxText = "", roundText] = argumentsText.split(ROUND);
  const words = splitWords(boxText);
  const [x, y, width, height] = lengthsOf(words) ?? [];
  const isInvalid = words.length !== XYWH_LENGTHS || x === undefined || y === undefined || width === undefined || height === undefined;
  if (isInvalid) {
    return failure("xywh() takes a left, a top, a width and a height, then optionally round and the radii");
  }

  function farSide({ start, size }: {
    start: Length;
    size: Length;
  }) {
    return minus({
      first: minus({
        first: FULL,
        second: start
      }),
      second: size
    });
  }

  return insetOf({
    name: "xywh",
    edges: {
      top: y,
      right: farSide({
        start: x,
        size: width
      }),
      bottom: farSide({
        start: y,
        size: height
      }),
      left: x
    },
    roundText
  });
}
