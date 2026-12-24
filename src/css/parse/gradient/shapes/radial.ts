import { clean, fail, GradientSpecKind, isFailure, MAX_STOP_POSITIONS } from "#src/css/parse/gradient/shared.js";
import type { Gradient, GradientPoint } from "#src/css/parse/gradient/shared.js";
import type { SizedSpec } from "#src/css/parse/gradient/spec.js";
import { parseStops } from "#src/css/parse/gradient/stops.js";
import { lengthOf, lengthPixels, lengthsOf } from "#src/css/parse/paint/clip/clip-length.js";
import type { Length, Place } from "#src/css/parse/paint/clip/clip-length.js";
import { CENTER, positionOf } from "#src/css/parse/paint/clip/position.js";
import { splitWords } from "#src/css/parse/syntax/split.js";

/** The size keywords of a radial gradient: how far it reaches from its center. */
const RadialSize = {
  CLOSEST_SIDE: "closest-side",
  FARTHEST_SIDE: "farthest-side",
  CLOSEST_CORNER: "closest-corner",
  FARTHEST_CORNER: "farthest-corner"
} as const;
const SIZE_KEYWORDS: ReadonlySet<string> = new Set(Object.values(RadialSize));
const CIRCLE = "circle";
const SHAPE_KEYWORDS: ReadonlySet<string> = new Set([CIRCLE, "ellipse"]);
const AT_POSITION = "at";

type RadialSpec = Extract<SizedSpec, { kind: typeof GradientSpecKind.RADIAL }>;
type RadialConfig = Pick<RadialSpec, "center" | "isCircle" | "radii" | "size">;

const DEFAULT_CONFIG: RadialConfig = {
  isCircle: false,
  size: RadialSize.FARTHEST_CORNER,
  radii: null,
  center: CENTER
};

/** The place the words after `at` name, or why they name none. */
export function readCenter(words: readonly string[]) {
  const isMissing = words.length === 0;
  if (isMissing) {
    return fail("expected a position after \"at\"");
  }

  return positionOf(words) ?? fail(`expected a position after "at" (sides, percentages, px, or two sides each with its distance), found "${words.join(" ")}"`);
}

function radiiFrom({ lengths, shape }: {
  lengths: readonly Length[];
  shape: string | undefined;
}) {
  const [across, down] = lengths;
  const isEllipse = across !== undefined && down !== undefined;
  if (isEllipse) {
    const isMisfit = shape === CIRCLE || lengths.length > MAX_STOP_POSITIONS;
    return isMisfit ? fail("expected one length for the radius of a circle, or two lengths or percentages for the radii of an ellipse") : {
      x: across,
      y: down
    } satisfies Place;
  }

  const isRadius = across !== undefined && across.percent === 0 && shape !== "ellipse";
  return isRadius ? {
    x: across,
    y: across
  } satisfies Place : fail("expected a length in px for the radius of a circle, or two lengths or percentages for the radii of an ellipse");
}

// `circle 50px at 10px 50%`: a shape, a size and a position, each one optional.
function readConfig(words: readonly string[]) {
  const iAt = words.findIndex(word => word.toLowerCase() === AT_POSITION);
  const hasPosition = iAt >= 0;
  const shapeWords = (hasPosition ? words.slice(0, iAt) : words).map(word => word.toLowerCase());
  const center = hasPosition ? readCenter(words.slice(iAt + 1)) : CENTER;
  if (isFailure(center)) {
    return center;
  }

  const shapes = shapeWords.filter(word => SHAPE_KEYWORDS.has(word));
  const sizes = shapeWords.filter(word => SIZE_KEYWORDS.has(word));
  const others = shapeWords.filter(word => !SHAPE_KEYWORDS.has(word) && !SIZE_KEYWORDS.has(word));
  const lengths = lengthsOf(others);
  const isUnreadable = lengths === null || shapes.length > 1 || sizes.length > 1;
  if (isUnreadable) {
    return fail(`expected a shape, a size or "at <position>", found "${words.join(" ")}"`);
  }

  const [shape] = shapes;
  const [size] = sizes;
  const hasLengths = lengths.length > 0;
  const isSizedTwice = hasLengths && size !== undefined;
  if (isSizedTwice) {
    return fail("expected a size keyword or lengths for the radii, not both");
  }

  const radii = hasLengths ? radiiFrom({
    lengths,
    shape
  }) : null;
  const isRadiusUnreadable = radii !== null && isFailure(radii);
  if (isRadiusUnreadable) {
    return radii;
  }

  return {
    isCircle: shape === CIRCLE,
    size: size ?? RadialSize.FARTHEST_CORNER,
    radii,
    center
  } satisfies RadialConfig;
}

/**
 * The radii a size keyword means around a center, in the units of `box`: a unit
 * box gives the fractions a brush maps.
 */
export function radiiOf({ config, center, box }: {
  config: Pick<RadialConfig, "isCircle" | "size">;
  center: GradientPoint;
  box: {
    width: number;
    height: number;
  };
}) {
  const across = [center.x, box.width - center.x].map(Math.abs);
  const down = [center.y, box.height - center.y].map(Math.abs);
  const isClosest = config.size === RadialSize.CLOSEST_SIDE || config.size === RadialSize.CLOSEST_CORNER;
  const isCorner = config.size === RadialSize.CLOSEST_CORNER || config.size === RadialSize.FARTHEST_CORNER;
  const pick = isClosest ? Math.min : Math.max;
  const side = {
    x: pick(...across),
    y: pick(...down)
  };
  if (!config.isCircle) {
    // The ellipse through a corner has the proportions of the one that touches the sides
    const scale = isCorner ? Math.SQRT2 : 1;
    return {
      x: side.x * scale,
      y: side.y * scale
    };
  }

  const radius = isCorner ? Math.hypot(side.x, side.y) : pick(side.x, side.y);
  return {
    x: radius,
    y: radius
  };
}

function isShare(place: Place) {
  return place.x.pixels === 0 && place.y.pixels === 0;
}

// A place in percentages, as fractions of the box.
function shareOf(place: Place) {
  return {
    x: lengthPixels({
      length: place.x,
      reference: 1
    }),
    y: lengthPixels({
      length: place.y,
      reference: 1
    })
  };
}

function isConfig(text: string) {
  const [first = ""] = splitWords(text);
  const lower = first.toLowerCase();
  return lower === AT_POSITION || SHAPE_KEYWORDS.has(lower) || SIZE_KEYWORDS.has(lower) || lengthOf(first) !== null;
}

/** The arguments of a radial gradient. */
export function parseRadial(args: string[]) {
  const [first = "", ...rest] = args;
  const isConfigured = isConfig(first);
  const config = isConfigured ? readConfig(splitWords(first)) : DEFAULT_CONFIG;
  if (isFailure(config)) {
    return config;
  }

  const stops = parseStops({ args: isConfigured ? rest : args });
  if (isFailure(stops)) {
    return stops;
  }

  const { center, radii } = config;
  const hasOnlyShares = isShare(center) && (radii === null || isShare(radii)) && !stops.hasPixels;
  if (!hasOnlyShares) {
    const spec: RadialSpec = {
      kind: GradientSpecKind.RADIAL,
      ...config,
      stops: stops.raw,
      isRepeating: false
    };
    return {
      isValid: true,
      gradient: {
        kind: GradientSpecKind.SIZED,
        spec,
        warnings: []
      } satisfies Gradient
    } as const;
  }

  const middle = shareOf(center);
  const reach = radii === null ? radiiOf({
    config,
    center: middle,
    box: {
      width: 1,
      height: 1
    }
  }) : shareOf(radii);
  const hasNoArea = reach.x <= 0 || reach.y <= 0;
  if (hasNoArea) {
    return fail("the gradient's size is zero here (a radial gradient on the edge of the element with closest-side or closest-corner)");
  }

  return {
    isValid: true,
    gradient: {
      kind: GradientSpecKind.RADIAL,
      center: {
        x: clean(middle.x),
        y: clean(middle.y)
      },
      radiusX: clean(reach.x),
      radiusY: clean(reach.y),
      stops: stops.stops,
      warnings: config.isCircle ? ["circle is a circle on a square element only (WinUI maps a gradient to the element's size, so it is an ellipse on any other; a radius in px, circle 80px, is exact)"] : []
    } satisfies Gradient
  } as const;
}
