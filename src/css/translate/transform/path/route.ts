import type { ElementSize } from "#src/css/translate/transform/transform-origin.js";

// A motion path as the window reads it: the build has turned every shape into
// points along it (route-text.ts), each coordinate a sum of px and of shares of
// what only the layout knows, so all that is left is to walk the points.

/** What a coordinate is a sum of: px, and shares of the measures below, in this order. */
export const ROUTE_MEASURES = ["one", "width", "height", "shorter", "longer", "diagonal", "startX", "startY"] as const;

/** The marks a route's text starts a point or itself with. */
export const RouteMark = {
  CLOSED: "closed",
  OPEN: "open",
  JUMP: "m",
  RAY: "ray",
  CONTAIN: "contain",
  REACH: "reach"
} as const;

/** How far a ray reaches, which a percentage of its distance is of. */
export const RaySize = {
  CLOSEST_SIDE: "closest-side",
  CLOSEST_CORNER: "closest-corner",
  FARTHEST_SIDE: "farthest-side",
  FARTHEST_CORNER: "farthest-corner",
  SIDES: "sides"
} as const;

/** One of the sizes in `RaySize`. */
type RaySize = (typeof RaySize)[keyof typeof RaySize];

const SEPARATOR = " ";
const DEGREES_PER_HALF_TURN = 180;
const FULL_TURN_DEGREES = 360;
// Two pieces that turn less than this are one curve, whose direction changes along them
const SMOOTH_DEGREES = 20;
const RIGHT_ANGLE = 90;
const HALF = 0.5;
const TERM_SEPARATOR = ",";

/** Where the path is measured: the box of the element around, and where the path starts in it. */
export interface RouteBox extends ElementSize {
  readonly start: {
    readonly x: number;
    readonly y: number;
  };
  /** Half of the longer side of the element that moves, which a contained ray stops short by. */
  readonly halfElement: number;
}

/** A place on a route and the direction it runs in there, in degrees clockwise from the right. */
interface RoutePlace {
  readonly x: number;
  readonly y: number;
  readonly degrees: number;
}

interface Vertex {
  readonly x: number;
  readonly y: number;
}

interface Piece {
  readonly from: Vertex;
  readonly to: Vertex;
  readonly length: number;
  readonly degrees: number;
}

function measuresOf({ width, height, start }: RouteBox) {
  return [1, width, height, Math.min(width, height), Math.max(width, height), Math.hypot(width, height) / Math.SQRT2, start.x, start.y];
}

function degreesOf({ from, to }: {
  from: Vertex;
  to: Vertex;
}) {
  return Math.atan2(to.y - from.y, to.x - from.x) / Math.PI * DEGREES_PER_HALF_TURN;
}

// A coordinate in px, by the measures its text has shares of.
function coordinate({ word, measures }: {
  word: string;
  measures: readonly number[];
}) {
  let sum = 0;
  for (const [i, share] of word.split(TERM_SEPARATOR).entries()) {
    sum += Number(share) * (measures[i] ?? 0);
  }

  return sum;
}

// The piece from one point to the next, none where they are one point.
function pieceBetween({ from, to }: Pick<Piece, "from" | "to">) {
  const length = Math.hypot(to.x - from.x, to.y - from.y);
  return length === 0 ? [] : [{
    from,
    to,
    length,
    degrees: degreesOf({
      from,
      to
    })
  } satisfies Piece];
}

// The pieces of a route in px, those of no length left out.
function piecesOf({ words, box }: {
  words: readonly string[];
  box: RouteBox;
}) {
  const measures = measuresOf(box);
  const pieces: Piece[] = [];
  let from: Vertex | null = null;
  let pending: number | null = null;
  for (const word of words) {
    const isMark = word === RouteMark.JUMP;
    if (isMark) {
      from = null;
      continue;
    }

    const amount = coordinate({
      word,
      measures
    });
    const isHorizontal = pending === null;
    if (isHorizontal) {
      pending = amount;
      continue;
    }

    const to: Vertex = {
      x: pending ?? 0,
      y: amount
    };
    pieces.push(
      ...from === null ? [] : pieceBetween({
      from,
      to
    })
    );
    from = to;
    pending = null;
  }

  return pieces;
}

// The turn from one direction to another, the short way round.
function turnBetween({ first, second }: {
  first: number;
  second: number;
}) {
  const turn = (second - first) % FULL_TURN_DEGREES;
  const isFar = Math.abs(turn) > DEGREES_PER_HALF_TURN;
  return isFar ? turn - Math.sign(turn) * FULL_TURN_DEGREES : turn;
}

// The direction a share of the way along a piece: on a curve it turns towards the piece before or after it.
function directionAt({ pieces, i, share, isClosed }: {
  pieces: readonly Piece[];
  i: number;
  share: number;
  isClosed: boolean;
}) {
  const own = pieces[i]?.degrees ?? 0;
  const isEarly = share < HALF;
  const iNeighbor = isEarly ? i - 1 : i + 1;
  const neighbor = isClosed ? pieces.at(iNeighbor % pieces.length) : pieces[iNeighbor];
  const turn = neighbor === undefined ? 0 : turnBetween({
    first: own,
    second: neighbor.degrees
  });
  const isCurve = Math.abs(turn) < SMOOTH_DEGREES;
  return isCurve ? own + turn * Math.abs(share - HALF) : own;
}

function placeOnPieces({ pieces, distance, isClosed }: {
  pieces: readonly Piece[];
  distance: number;
  isClosed: boolean;
}) {
  let left = distance;
  for (const [i, { from, to, length }] of pieces.entries()) {
    const isHere = left <= length || i === pieces.length - 1;
    if (!isHere) {
      left -= length;
      continue;
    }

    const share = Math.min(1, left / length);
    return {
      x: from.x + (to.x - from.x) * share,
      y: from.y + (to.y - from.y) * share,
      degrees: directionAt({
        pieces,
        i,
        share,
        isClosed
      })
    } satisfies RoutePlace;
  }

  return null;
}

// How far a ray reaches from its start to the box, by its size keyword.
function rayLength({ size, degrees, box: { width, height, start } }: {
  size: string;
  degrees: number;
  box: RouteBox;
}) {
  const sides = [Math.abs(start.x), Math.abs(width - start.x)] as const;
  const ends = [Math.abs(start.y), Math.abs(height - start.y)] as const;
  const isNearest = size === RaySize.CLOSEST_SIDE || size === RaySize.CLOSEST_CORNER;
  const pick = isNearest ? Math.min : Math.max;
  const isCorner = size === RaySize.CLOSEST_CORNER || size === RaySize.FARTHEST_CORNER;
  if (isCorner) {
    return Math.hypot(pick(...sides), pick(...ends));
  }

  const isSide = size !== RaySize.SIDES;
  if (isSide) {
    return pick(...sides, ...ends);
  }

  const angle = (degrees - RIGHT_ANGLE) / DEGREES_PER_HALF_TURN * Math.PI;
  const [towardsX, towardsY] = [Math.cos(angle), Math.sin(angle)];
  const toSide = (towardsX > 0 ? width - start.x : -start.x) / towardsX;
  const toEnd = (towardsY > 0 ? height - start.y : -start.y) / towardsY;
  return Math.max(0, Math.min(...[toSide, toEnd].filter(Number.isFinite)));
}

/** A place of two coordinates (`10,0.5 0,0,1`) in a box, in px. */
export function resolvedPlace({ text, size }: {
  text: string;
  size: ElementSize;
}) {
  const measures = measuresOf({
    ...size,
    start: {
      x: 0,
      y: 0
    },
    halfElement: 0
  });
  const [x = 0, y = 0] = text.split(SEPARATOR).map(word => coordinate({
    word,
    measures
  }));
  return {
    x,
    y
  };
}

/** The distance along a route: px and a share of its length. */
export interface RouteDistance {
  readonly pixels: number;
  readonly fraction: number;
}

/** Where a distance along a route is, in the box, or null for a route of no length. */
export function placeAlong({ route, distance, box }: {
  route: string;
  distance: RouteDistance;
  box: RouteBox;
}) {
  const [mark = "", ...words] = route.split(SEPARATOR);
  const isRay = mark === RouteMark.RAY;
  if (isRay) {
    const [degreesText = "0", size = "", contain, ...place] = words;
    const degrees = Number(degreesText);
    const measures = measuresOf(box);
    const [startX = box.start.x, startY = box.start.y] = place.map(word => coordinate({
      word,
      measures
    }));
    const length = rayLength({
      size,
      degrees,
      box: {
        ...box,
        start: {
          x: startX,
          y: startY
        }
      }
    });
    const reach = distance.pixels + distance.fraction * Math.max(0, length - (contain === RouteMark.CONTAIN ? box.halfElement : 0));
    const angle = (degrees - RIGHT_ANGLE) / DEGREES_PER_HALF_TURN * Math.PI;
    return {
      x: startX + Math.cos(angle) * reach,
      y: startY + Math.sin(angle) * reach,
      degrees: degrees - RIGHT_ANGLE
    } satisfies RoutePlace;
  }

  const pieces = piecesOf({
    words,
    box
  });
  let whole = 0;
  for (const { length } of pieces) {
    whole += length;
  }

  const along = distance.pixels + distance.fraction * whole;
  const isClosed = mark === RouteMark.CLOSED && whole > 0;
  // The end of a closed path is its start, but 100% of it is the end it was walked to
  const isPastEnd = along > whole || along < 0;
  const wrapped = isPastEnd ? (along % whole + whole) % whole : along;
  return placeOnPieces({
    pieces,
    isClosed,
    distance: isClosed ? wrapped : Math.min(Math.max(along, 0), whole)
  });
}
