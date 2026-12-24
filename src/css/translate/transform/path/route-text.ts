import { RaySize, ROUTE_MEASURES, RouteMark } from "./route.ts";
import { outlineCommands } from "./outline-commands.ts";
import { type RoutePoint, routePoints } from "./curve-points.ts";
import { parseDegrees } from "#src/css/parse/math/angles.js";
import { type ClipShape, parseClipPath, resolveClipShape } from "#src/css/parse/paint/clip-shapes.js";
import { ClipKind } from "#src/css/parse/paint/clip-resolve.js";
import type { Length, Place } from "#src/css/parse/paint/clip/clip-length.js";
import { positionOf } from "#src/css/parse/paint/clip/position.js";
import { splitWords } from "#src/css/parse/math/values.js";

// `offset-path` read at build time: `path()`, `shape()`, the basic shapes and a
// box become the points along them, `ray()` its direction, as the short text
// route.ts walks in the window. A percentage is a share of a box whose size only
// the layout knows, so each coordinate says how much of it is px and how much is
// width or height: found by resolving the shape in three boxes.

const RAY = /^ray\((.*)\)$/isu;
const HAS_POSITION = /\sat\s/iu;
const RAY_SIZES: readonly string[] = Object.values(RaySize);
const AT_WORD = "at";
const ELLIPSE_POINTS = 48;
const FULL_TURN = 2 * Math.PI;
const DIGITS = 3;
const PERCENT_SCALE = 100;
const BASE = 10_000;
const HALF = 0.5;
const FAR_OFF = 0.05;
const TERM_SEPARATOR = ",";
const SEPARATOR = " ";
const UNREADABLE = "expected none, ray(), path(), shape(), a basic shape (circle(), inset(), polygon()...) or border-box";

type Shares = Partial<Record<(typeof ROUTE_MEASURES)[number], number>>;

function rounded(value: number) {
  return Number(value.toFixed(DIGITS)) + 0;
}

function coordinateText(shares: Shares) {
  const terms = ROUTE_MEASURES.map(measure => rounded(shares[measure] ?? 0));
  const last = Math.max(0, terms.findLastIndex(term => term !== 0));
  return terms.slice(0, last + 1).join(TERM_SEPARATOR);
}

function lengthShares({ length, whole }: {
  length: Length;
  whole: "width" | "height";
}) {
  return {
    one: length.pixels,
    [whole]: length.percent / PERCENT_SCALE
  } satisfies Shares;
}

function failure(reason: string) {
  return {
    isValid: false,
    reason
  } as const;
}

function success(words: readonly string[]) {
  return {
    isValid: true,
    text: words.join(SEPARATOR)
  } as const;
}

/** A place in the box as the two coordinates a route's text spells. */
export function placeWords({ x, y }: Place) {
  return [coordinateText(
    lengthShares({
      length: x,
      whole: "width"
    })
  ), coordinateText(
    lengthShares({
      length: y,
      whole: "height"
    })
  )];
}

function rayText(argumentsText: string) {
  const written = splitWords(argumentsText).map(word => word.toLowerCase());
  const iAt = written.indexOf(AT_WORD);
  const hasPosition = iAt >= 0;
  const words = hasPosition ? written.slice(0, iAt) : written;
  const place = hasPosition ? positionOf(written.slice(iAt + 1)) : undefined;

  const angle = words.find(word => parseDegrees(word) !== null);
  const size = words.find(word => RAY_SIZES.includes(word));
  const isContained = words.includes(RouteMark.CONTAIN);
  const count = [angle, size, isContained ? RouteMark.CONTAIN : undefined].filter(word => word !== undefined).length;
  const isReadable = angle !== undefined && count === words.length && place !== null;
  return isReadable ? success([
    RouteMark.RAY,
    String(parseDegrees(angle)),
    size ?? RaySize.CLOSEST_SIDE,
    isContained ? RouteMark.CONTAIN : RouteMark.REACH,
    ...place === undefined ? [] : placeWords(place)
  ]) : failure("ray() takes an angle in deg, a size (closest-side, farthest-corner...), contain and a place (at 10px 50%)");
}

type RoundShape = Extract<ClipShape, { kind: typeof ClipKind.CIRCLE | typeof ClipKind.ELLIPSE }>;

// The radius of a circle or an ellipse along one axis as shares; null for a keyword that needs the center to be in the middle.
function radiusShares({ radius, whole, isCentered, isCircle }: {
  radius: Extract<RoundShape, { kind: typeof ClipKind.CIRCLE }>["radius"];
  whole: "width" | "height";
  isCentered: boolean;
  isCircle: boolean;
}) {
  const isLength = typeof radius !== "string";
  if (isLength) {
    const measure = isCircle ? "diagonal" : whole;
    return {
      one: radius.pixels,
      [measure]: radius.percent / PERCENT_SCALE
    } satisfies Shares;
  }

  const isNearest = radius === RaySize.CLOSEST_SIDE;
  const measure = isNearest ? "shorter" : "longer";
  return isCentered ? { [isCircle ? measure : whole]: HALF } satisfies Shares : null;
}

function scaled({ shares, factor }: {
  shares: Shares;
  factor: number;
}) {
  return Object.fromEntries(Object.entries(shares).map(([measure, share]) => [measure, share * factor]));
}

function summed({ first, second }: {
  first: Shares;
  second: Shares;
}) {
  return Object.fromEntries(ROUTE_MEASURES.map(measure => [measure, (first[measure] ?? 0) + (second[measure] ?? 0)]));
}

function isMiddle({ percent, pixels }: Length) {
  return percent === PERCENT_SCALE / 2 && pixels === 0;
}

// A circle or an ellipse, from its rightmost point clockwise as SVG draws one.
function roundText({ shape, hasPosition }: {
  shape: RoundShape;
  hasPosition: boolean;
}) {
  const isCircle = shape.kind === ClipKind.CIRCLE;
  const isCentered = isMiddle(shape.center.x) && isMiddle(shape.center.y);
  const radiusX = radiusShares({
    radius: isCircle ? shape.radius : shape.radiusX,
    whole: "width",
    isCentered,
    isCircle
  });
  const radiusY = radiusShares({
    radius: isCircle ? shape.radius : shape.radiusY,
    whole: "height",
    isCentered,
    isCircle
  });
  const isUnknown = radiusX === null || radiusY === null;
  if (isUnknown) {
    return failure(`${shape.kind}() around a point off the middle needs its radius in px or a percentage`);
  }

  // Without `at` the shape is where offset-position says
  const centerX: Shares = hasPosition ? lengthShares({
    length: shape.center.x,
    whole: "width"
  }) : { startX: 1 };
  const centerY: Shares = hasPosition ? lengthShares({
    length: shape.center.y,
    whole: "height"
  }) : { startY: 1 };
  const points = Array.from({ length: ELLIPSE_POINTS + 1 }, (_unused, i) => {
    const angle = i / ELLIPSE_POINTS * FULL_TURN;
    return [coordinateText(
      summed({
        first: centerX,
        second: scaled({
          shares: radiusX,
          factor: Math.cos(angle)
        })
      })
    ), coordinateText(
      summed({
        first: centerY,
        second: scaled({
          shares: radiusY,
          factor: Math.sin(angle)
        })
      })
    )];
  });
  return success([RouteMark.CLOSED, ...points.flat()]);
}

function pointsIn({ shape, width, height }: {
  shape: ClipShape;
  width: number;
  height: number;
}) {
  return routePoints(
    outlineCommands(
      resolveClipShape({
        shape,
        width,
        height
      })
    )
  );
}

// Whether a point says no more than the line between its neighbors does.
function isOnLine({ before, point, after }: {
  before: RoutePoint;
  point: RoutePoint;
  after: RoutePoint;
}) {
  const [alongX, alongY] = [after.x - before.x, after.y - before.y];
  const length = Math.hypot(alongX, alongY);
  const off = Math.abs(alongX * (point.y - before.y) - alongY * (point.x - before.x)) / (length || 1);
  const isBetween = (point.x - before.x) * alongX + (point.y - before.y) * alongY > 0;
  return length > 0 && isBetween && off < FAR_OFF;
}

// The points that matter, by their place in the list.
function keptPoints(points: readonly RoutePoint[]) {
  const kept: number[] = [];
  for (const [i, point] of points.entries()) {
    const before = points[kept.at(-1) ?? -1];
    const after = points[i + 1];
    const isDropped = before !== undefined && after !== undefined && !point.isJump && !after.isJump && isOnLine({
      before,
      point,
      after
    });
    if (!isDropped) {
      kept.push(i);
    }
  }

  return kept;
}

function outlineText(shape: ClipShape) {
  const base = pointsIn({
    shape,
    width: BASE,
    height: BASE
  });
  const wider = pointsIn({
    shape,
    width: 2 * BASE,
    height: BASE
  });
  const taller = pointsIn({
    shape,
    width: BASE,
    height: 2 * BASE
  });
  const words = keptPoints(base).flatMap(i => {
    const point = base[i];
    const isMissing = point === undefined;
    if (isMissing) {
      return [];
    }

    const coordinates = (["x", "y"] as const).map(axis => {
      const width = ((wider[i]?.[axis] ?? 0) - point[axis]) / BASE;
      const height = ((taller[i]?.[axis] ?? 0) - point[axis]) / BASE;
      return coordinateText({
        one: point[axis] - (width + height) * BASE,
        width,
        height
      });
    });
    const isJump = point.isJump && i > 0;
    return [...isJump ? [RouteMark.JUMP] : [], ...coordinates];
  });
  const [first] = base;
  const last = base.at(-1);
  const isClosed = first !== undefined && last !== undefined && Math.hypot(first.x - last.x, first.y - last.y) < FAR_OFF;
  const isEmpty = base.length <= 1;
  return isEmpty ? failure("the path has no length") : success([isClosed ? RouteMark.CLOSED : RouteMark.OPEN, ...words]);
}

/** Reads an `offset-path` that is not `none` into the text the window walks, or says why it is none. */
export function routeText(value: string) {
  const ray = RAY.exec(value.trim());
  const isRay = ray !== null;
  if (isRay) {
    return rayText(ray[1] ?? "");
  }

  const read = parseClipPath(value);
  if (!read.isValid) {
    return failure(UNREADABLE);
  }

  const { shape } = read;
  const isShapeless = shape === null;
  if (isShapeless) {
    return failure(UNREADABLE);
  }

  const isOtherBox = shape.box !== undefined;
  if (isOtherBox) {
    return failure(`${shape.box} is not measured: the path is laid in the whole box of the element around, its border and padding included; write border-box`);
  }

  const isRound = shape.kind === ClipKind.CIRCLE || shape.kind === ClipKind.ELLIPSE;
  return isRound ? roundText({
    shape,
    hasPosition: HAS_POSITION.test(value)
  }) : outlineText(shape);
}
