import { FillRule } from "#src/win2d/context-2d/names.js";
import { ClipKind } from "./clip-resolve.ts";
import { cssBoxOf, GeometryBox, isGeometryBox } from "./clip/geometry-boxes.ts";
import { insetShape, rectShape, xywhShape } from "./clip/box-shapes.ts";
import { LENGTH, lengthOf, lengthsOf, PLACE } from "./clip/clip-length.ts";
import { CENTER, positionOf } from "./clip/position.ts";
import { SHAPE_COMMAND } from "./clip/shape-schema.ts";
import { shapeCommandsOf } from "./clip/shape-commands.ts";
import { z } from "zod";
import { parseLength } from "#src/css/parse/math/values.js";
import { splitCommas, splitWords } from "#src/css/parse/syntax/split.js";
import { parsePathData } from "#src/css/parse/math/svg-path.js";

export { resolveClipShape, type ResolvedClip } from "./clip-resolve.ts";

// The basic shapes of `clip-path`. A shape is read at build time with its
// lengths and percentages as written; the window resolves it against the
// element's size (`resolveClipShape`), which is when the size is known.

export const RADIUS = z.union([LENGTH, z.enum(["closest-side", "farthest-side"])]);

const RULE = z.enum(FillRule);

const BASIC_SHAPE = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal(ClipKind.BOX) }),
  z.object({
    kind: z.literal(ClipKind.CORNERS),
    /** The radius of each corner in px, from the top left clockwise */
    radii: z.array(z.number()),
    /** The superellipse of each corner: 1 is round, 2 a squircle, 0 a bevel, -1 a scoop */
    curvatures: z.array(z.number()),
    /** The color the border is drawn in, or null for the one the element's BorderBrush has */
    border: z.string().nullable()
  }),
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
    center: PLACE
  }),
  z.object({
    kind: z.literal(ClipKind.ELLIPSE),
    radiusX: RADIUS,
    radiusY: RADIUS,
    center: PLACE
  }),
  z.object({
    kind: z.literal(ClipKind.POLYGON),
    rule: RULE,
    /** How far each vertex is rounded, in px */
    radius: z.number(),
    points: z.array(PLACE)
  }),
  z.object({
    kind: z.literal(ClipKind.PATH),
    rule: RULE,
    data: z.string()
  }),
  z.object({
    kind: z.literal(ClipKind.SHAPE),
    rule: RULE,
    commands: z.array(SHAPE_COMMAND)
  })
]);

const CLIP_SHAPE = z.intersection(
                     BASIC_SHAPE, z.object({
  /** The box the shape is measured in; absent for the border box */
  box: z.enum(GeometryBox).optional()
})
                   );

/** A `clip-path` basic shape, as written, and the box it is measured in. */
export type ClipShape = z.infer<typeof CLIP_SHAPE>;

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
const URL = "url";
const ROUND = "round";
const FROM = "from";
const EXPECTED = "expected none, inset(), rect(), xywh(), circle(), ellipse(), polygon(), path(), shape() or a box (border-box, padding-box, content-box)";

function failure(reason: string) {
  return {
    isValid: false,
    reason
  } as const;
}

// The words before `at` and the position after it (centered when there is none).
function radiiAndCenter(argumentsText: string) {
  const words = splitWords(argumentsText);
  const iAt = words.findIndex(word => word.toLowerCase() === "at");
  const hasPosition = iAt >= 0;
  return {
    radiusWords: hasPosition ? words.slice(0, iAt) : words,
    center: hasPosition ? positionOf(words.slice(iAt + 1)) : CENTER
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

function ruleOf(word: string) {
  const lower = word.toLowerCase();
  const isRule = lower === FillRule.NONZERO || lower === FillRule.EVENODD;
  return isRule ? lower : null;
}

// What comes before the first point: a fill rule, `round` with a length, both in either order, or null for a point.
function polygonOptions(text: string) {
  const words = splitWords(text);
  const iRound = words.findIndex(word => word.toLowerCase() === ROUND);
  const hasRadius = iRound >= 0;
  const radius = hasRadius ? parseLength(words[iRound + 1] ?? "") : 0;
  const ruleWords = hasRadius ? words.toSpliced(iRound, 2) : words;
  const rule = ruleWords.length === 0 ? FillRule.NONZERO : ruleOf(ruleWords[0] ?? "");
  const isPoint = rule === null || ruleWords.length > 1 || radius === null || radius < 0;
  return isPoint ? null : {
    rule,
    radius
  };
}

function polygonShape(argumentsText: string) {
  const [first = "", ...rest] = splitCommas(argumentsText);
  const options = polygonOptions(first);
  const pointTexts = options === null ? [first, ...rest] : rest;
  const points = pointTexts.map(text => {
    const [x, y, ...others] = lengthsOf(splitWords(text)) ?? [];
    const isPoint = x !== undefined && y !== undefined && others.length === 0;
    return isPoint ? {
      x,
      y
    } : null;
  });
  const isValid = points.length >= 1 && points.every(point => point !== null);
  return isValid ? {
    isValid: true,
    shape: {
      kind: ClipKind.POLYGON,
      rule: options?.rule ?? FillRule.NONZERO,
      radius: options?.radius ?? 0,
      points
    }
  } as const : failure("polygon() takes an optional fill rule, an optional round with a length in px, and points of two lengths or percentages, separated by commas");
}

function pathShape(argumentsText: string) {
  const match = /^(?:(nonzero|evenodd)\s*,\s*)?(["'])(.*)\2$/isu.exec(argumentsText.trim());
  const isQuoted = match !== null;
  if (!isQuoted) {
    return failure("path() takes an optional fill rule and the path data in quotes");
  }

  const [, ruleText = FillRule.NONZERO, , data = ""] = match;
  const result = parsePathData(data);
  const rule = ruleOf(ruleText) ?? FillRule.NONZERO;
  return result.isValid ? {
    isValid: true,
    shape: {
      kind: ClipKind.PATH,
      rule,
      data
    }
  } as const : failure(`path(): ${result.reason}`);
}

function commandShape(argumentsText: string) {
  const [head = "", ...texts] = splitCommas(argumentsText);
  const words = splitWords(head);
  const rule = ruleOf(words[0] ?? "");
  const [from = "", ...placeWords] = rule === null ? words : words.slice(1);
  const start = positionOf(placeWords);
  const isUnreadable = from.toLowerCase() !== FROM || start === null || texts.length === 0;
  if (isUnreadable) {
    return failure("shape() takes an optional fill rule, from and a position, then commands separated by commas");
  }

  const result = shapeCommandsOf({
    start,
    texts
  });
  return result.isValid ? {
    isValid: true,
    shape: {
      kind: ClipKind.SHAPE,
      rule: rule ?? FillRule.NONZERO,
      commands: result.commands
    }
  } as const : result;
}

const SHAPES = new Map<string, (argumentsText: string) => ClipResult>([
  ["inset", insetShape],
  ["rect", rectShape],
  ["xywh", xywhShape],
  ["circle", circleShape],
  ["ellipse", ellipseShape],
  ["polygon", polygonShape],
  ["path", pathShape],
  ["shape", commandShape]
]);

function shapeResult(text: string) {
  const match = SHAPE_FUNCTION.exec(text);
  const name = (match?.[1] ?? "").toLowerCase();
  const isReference = name === URL;
  if (isReference) {
    return failure("url() names an SVG <clipPath>, which WinUI has no element for; write the shape itself, such as path(\"...\")");
  }

  const read = SHAPES.get(name);
  const isUnknown = match === null || read === undefined;
  return isUnknown ? failure(EXPECTED) : read(match[2] ?? "");
}

/**
 * A `clip-path` value: `none`, one basic shape, a geometry box, or a shape and
 * the box it is measured in; `reason` says what is wrong with anything else.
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

  const boxes = words.filter(word => isGeometryBox(word));
  const shapeWords = words.filter(word => !isGeometryBox(word));
  const isCrowded = boxes.length > 1 || shapeWords.length > 1 || words.length === 0;
  if (isCrowded) {
    return failure(EXPECTED);
  }

  const [shapeText] = shapeWords;
  const result: ClipResult = shapeText === undefined ? {
    isValid: true,
    shape: {
       kind: ClipKind.BOX 
    }
  } : shapeResult(shapeText);
  const box = cssBoxOf(boxes[0]);
  const isPlain = !result.isValid || result.shape === null || box === undefined;
  return isPlain ? result : {
    isValid: true,
    shape: {
      ...result.shape,
      box
    } satisfies ClipShape
  } as const;
}

/** The shape a write of the CSS runtime carries, from its JSON. */
export function readClipShape(json: string) {
  return CLIP_SHAPE.parse(JSON.parse(json));
}
