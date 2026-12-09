import { FillRule } from "#src/win2d/context-2d/names.js";
import { ClipKind, CORNERS } from "./clip-resolve.ts";
import { PERCENT_SCALE } from "./clip-resolve.ts";
import { ZERO } from "./clip-resolve.ts";
import { z } from "zod";
import { parseLength, parsePercent } from "#src/css/parse/math/values.js";
import { splitSlash, splitWords } from "#src/css/parse/syntax/split.js";
import { parsePathData } from "#src/css/parse/math/svg-path.js";

export { resolveClipShape, type ResolvedClip } from "./clip-resolve.ts";

// The basic shapes of `clip-path`: `inset()` (with `round`), `circle()`,
// `ellipse()`, `polygon()` and `path()`. A shape is read at build time with its
// lengths and percentages as written; the window resolves it against the
// element's size (`resolveClipShape`), which is when the size is known.

const LENGTH = z.object({
  value: z.number(),
  isPercent: z.boolean()
});

export const RADIUS = z.union([LENGTH, z.enum(["closest-side", "farthest-side"])]);

const CENTER = z.object({
  x: LENGTH,
  y: LENGTH
});

const RULE = z.enum(FillRule);

const CLIP_SHAPE = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal(ClipKind.INSET),
    top: LENGTH,
    right: LENGTH,
    bottom: LENGTH,
    left: LENGTH,
    radiiX: z.array(LENGTH),
    radiiY: z.array(LENGTH)
  }),
  z.object({
    kind: z.literal(ClipKind.CIRCLE),
    radius: RADIUS,
    center: CENTER
  }),
  z.object({
    kind: z.literal(ClipKind.ELLIPSE),
    radiusX: RADIUS,
    radiusY: RADIUS,
    center: CENTER
  }),
  z.object({
    kind: z.literal(ClipKind.POLYGON),
    rule: RULE,
    points: z.array(CENTER)
  }),
  z.object({
    kind: z.literal(ClipKind.PATH),
    rule: RULE,
    data: z.string()
  })
]);

/** A `clip-path` basic shape, as written. */
export type ClipShape = z.infer<typeof CLIP_SHAPE>;

/** A length of a clip shape. */
export type Length = z.infer<typeof LENGTH>;

/** What reading a `clip-path` gives: the shape (null for `none`), or why it is not one. */
type ClipResult =
  | {
    readonly isValid: true;
    readonly shape: ClipShape | null;
  }
  | {
    readonly isValid: false;
    readonly reason: string;
  };

const SHAPE_FUNCTION = /^([a-z]+)\((.*)\)$/isu;

const MAX_POSITION_WORDS = 2;

const HALF = 0.5;

const POSITION_KEYWORDS = new Map([
  ["left", 0],
  ["top", 0],
  ["center", HALF],
  ["right", 1],
  ["bottom", 1]
]);

const CENTERED: Length = {
  value: HALF * PERCENT_SCALE,
  isPercent: true
};

const GEOMETRY_BOXES = new Set(["border-box", "padding-box", "content-box", "margin-box", "fill-box", "stroke-box", "view-box"]);

const UNSUPPORTED = new Set(["rect", "xywh", "url"]);

function lengthOf(word: string) {
  const fraction = parsePercent(word);
  const isPercent = fraction !== null;
  if (isPercent) {
    return {
      value: fraction * PERCENT_SCALE,
      isPercent: true
    } satisfies Length;
  }

  const pixels = parseLength(word);
  return pixels === null ? null : {
    value: pixels,
    isPercent: false
  } satisfies Length;
}

function failure(reason: string) {
  return {
    isValid: false,
    reason
  } as const;
}

// One to four values, as the edges of a box take them: top, right, bottom, left.
function expandSides<Value>(values: readonly Value[]) {
  const [top, right = top, bottom = top, left = right] = values;
  return [top, right, bottom, left];
}

function lengthsOf(words: readonly string[]) {
  const lengths = words.map(word => lengthOf(word));
  return lengths.every(length => length !== null) ? lengths : null;
}

function hasCornerCount(lengths: readonly Length[] | null) {
  return lengths !== null && lengths.length >= 1 && lengths.length <= CORNERS;
}

function insetShape(argumentsText: string) {
  const [boxText = "", roundText] = argumentsText.split(/\s+round\s+/iu);
  const box = lengthsOf(splitWords(boxText));
  const isBoxValid = box !== null && box.length >= 1 && box.length <= CORNERS;
  if (!isBoxValid) {
    return failure("inset() takes one to four lengths or percentages, then optionally round and the radii");
  }

  const [top, right, bottom, left] = expandSides(box);
  const [horizontalText = "", verticalText] = splitSlash(roundText ?? "");
  const horizontal = roundText === undefined ? [ZERO] : lengthsOf(splitWords(horizontalText));
  const vertical = verticalText === undefined ? horizontal : lengthsOf(splitWords(verticalText));
  const hasSides = top !== undefined && right !== undefined && bottom !== undefined && left !== undefined;
  const isRadiusValid = hasCornerCount(horizontal) && hasCornerCount(vertical);
  const isInvalid = !isRadiusValid || !hasSides || horizontal === null || vertical === null;
  if (isInvalid) {
    return failure("inset() round takes one to four radii, optionally a slash and one to four more");
  }

  return {
    isValid: true,
    shape: {
      kind: ClipKind.INSET,
      top,
      right,
      bottom,
      left,
      radiiX: expandSides(horizontal).filter(radius => radius !== undefined),
      radiiY: expandSides(vertical).filter(radius => radius !== undefined)
    }
  } as const;
}

// One axis of a `<position>`: a keyword or a length.
function positionAxis(word: string) {
  const fraction = POSITION_KEYWORDS.get(word.toLowerCase());
  const isKeyword = fraction !== undefined;
  return isKeyword ? {
    value: fraction * PERCENT_SCALE,
    isPercent: true
  } satisfies Length : lengthOf(word);
}

// `<position>`: one or two words (a lone word is the horizontal axis, unless it is top or bottom).
function positionOf(words: readonly string[]) {
  const isTooLong = words.length > MAX_POSITION_WORDS;
  if (isTooLong) {
    return null;
  }

  const [first = "center", second] = words;
  const isVerticalFirst = ["top", "bottom"].includes(first.toLowerCase()) && second !== undefined && !["top", "bottom"].includes(second.toLowerCase());
  const [xWord, yWord] = isVerticalFirst ? [second ?? "center", first] : [first, second ?? "center"];
  const [x, y] = [positionAxis(xWord), positionAxis(yWord)];
  const isLoneVertical = words.length === 1 && ["top", "bottom"].includes(first.toLowerCase());
  if (isLoneVertical) {
    const lone = positionAxis(first);
    return lone === null ? null : {
      x: CENTERED,
      y: lone
    };
  }

  const isPlaced = x !== null && y !== null;
  return isPlaced ? {
    x,
    y
  } : null;
}

// The words before `at` and the position after it (centered when there is none).
function radiiAndCenter(argumentsText: string) {
  const words = splitWords(argumentsText);
  const iAt = words.findIndex(word => word.toLowerCase() === "at");
  const hasPosition = iAt >= 0;
  const radiusWords = hasPosition ? words.slice(0, iAt) : words;
  const center = hasPosition ? positionOf(words.slice(iAt + 1)) : {
    x: CENTERED,
    y: CENTERED
  };
  return {
    radiusWords,
    center
  };
}

function radiusOf(word: string) {
  const keyword = word.toLowerCase();
  const isKeyword = keyword === "closest-side" || keyword === "farthest-side";
  return isKeyword ? keyword : lengthOf(word);
}

function circleShape(argumentsText: string) {
  const { radiusWords, center } = radiiAndCenter(argumentsText);
  const radius = radiusWords.length === 0 ? "closest-side" : radiusOf(radiusWords[0] ?? "");
  const isValid = center !== null && radiusWords.length <= 1 && radius !== null;
  return isValid ? {
    isValid: true,
    shape: {
      kind: ClipKind.CIRCLE,
      radius,
      center
    }
  } as const : failure("circle() takes an optional radius and an optional at position");
}

function ellipseShape(argumentsText: string) {
  const { radiusWords, center } = radiiAndCenter(argumentsText);
  const isDefault = radiusWords.length === 0;
  const radiusX = isDefault ? "closest-side" : radiusOf(radiusWords[0] ?? "");
  const radiusY = isDefault ? "closest-side" : radiusOf(radiusWords[1] ?? "");
  const isValid = center !== null && (isDefault || radiusWords.length === 2) && radiusX !== null && radiusY !== null;
  return isValid ? {
    isValid: true,
    shape: {
      kind: ClipKind.ELLIPSE,
      radiusX,
      radiusY,
      center
    }
  } as const : failure("ellipse() takes no radii or two, and an optional at position");
}

function polygonShape(argumentsText: string) {
  const [first = "", ...rest] = argumentsText.split(",").map(part => part.trim());
  const isRule = first === FillRule.NONZERO || first === FillRule.EVENODD;
  const rule = isRule ? first : FillRule.NONZERO;
  const pointTexts = isRule ? rest : [first, ...rest];
  const points = pointTexts.map(text => lengthsOf(splitWords(text)));
  const isValid = points.length >= 1 && points.every(point => point !== null && point.length === 2);
  if (!isValid) {
    return failure("polygon() takes an optional fill rule and points of two lengths or percentages, separated by commas");
  }

  return {
    isValid: true,
    shape: {
      kind: ClipKind.POLYGON,
      rule,
      points: points.flatMap(point => {
        const [x, y] = point ?? [];
        const isPoint = x !== undefined && y !== undefined;
        return isPoint ? [{
          x,
          y
        }] : [];
      })
    }
  } as const;
}

function pathShape(argumentsText: string) {
  const match = /^(?:(nonzero|evenodd)\s*,\s*)?(["'])(.*)\2$/isu.exec(argumentsText.trim());
  const isQuoted = match !== null;
  if (!isQuoted) {
    return failure("path() takes an optional fill rule and the path data in quotes");
  }

  const [, ruleText = FillRule.NONZERO, , data = ""] = match;
  const result = parsePathData(data);
  const rule = ruleText.toLowerCase() === FillRule.EVENODD ? FillRule.EVENODD : FillRule.NONZERO;
  return result.isValid ? {
    isValid: true,
    shape: {
      kind: ClipKind.PATH,
      rule,
      data
    }
  } as const : failure(`path(): ${result.reason}`);
}

const SHAPES = new Map<string, (argumentsText: string) => ClipResult>([
  ["inset", insetShape],
  ["circle", circleShape],
  ["ellipse", ellipseShape],
  ["polygon", polygonShape],
  ["path", pathShape]
]);

/**
 * A `clip-path` value: `none`, or one basic shape (with a geometry box
 * after it, which is ignored); `reason` says what is wrong with anything else.
 */
export function parseClipPath(text: string) {
  const words = splitWords(text.trim());
  const isNone = words.length === 1 && words[0]?.toLowerCase() === "none";
  if (isNone) {
    return {
      isValid: true,
      shape: null
    } as const;
  }

  const shapeWords = words.filter(word => !GEOMETRY_BOXES.has(word.toLowerCase()));
  const [shapeText = ""] = shapeWords;
  const match = SHAPE_FUNCTION.exec(shapeText);
  const name = (match?.[1] ?? "").toLowerCase();
  const isUnsupported = UNSUPPORTED.has(name);
  if (isUnsupported) {
    return failure(`${name}() has no WinUI meaning (inset, circle, ellipse, polygon and path have)`);
  }

  const read = SHAPES.get(name);
  const isUnknown = match === null || read === undefined || shapeWords.length !== 1;
  return isUnknown ? failure("expected none, inset(), circle(), ellipse(), polygon() or path()") : read(match[2] ?? "");
}

/** The shape a write of the CSS runtime carries, from its JSON. */
export function readClipShape(json: string) {
  return CLIP_SHAPE.parse(JSON.parse(json));
}
