import { clean, fail, GradientSpecKind, isFailure, MAX_STOP_POSITIONS, MIDDLE, point } from "#src/css/parse/gradient/shared.js";
import type { Gradient, GradientPoint } from "#src/css/parse/gradient/shared.js";
import { parseStops } from "#src/css/parse/gradient/stops.js";
import { parseLength, parsePercent, splitWords } from "#src/css/parse/math/values.js";

const HORIZONTAL_SIDES = new Map([
  ["left", 0],
  ["center", MIDDLE],
  ["right", 1]
]);
const VERTICAL_SIDES = new Map([
  ["top", 0],
  ["center", MIDDLE],
  ["bottom", 1]
]);
const HORIZONTAL_ONLY = new Set(["left", "right"]);
const VERTICAL_ONLY = new Set(["top", "bottom"]);
const SIZE_KEYWORDS = new Set(["closest-side", "closest-corner", "farthest-side", "farthest-corner"]);
const SHAPE_KEYWORDS = new Set(["circle", "ellipse"]);

function axisWords(words: string[]) {
  const [first = "center", second = "center"] = words;
  const isSingleVertical = words.length === 1 && VERTICAL_ONLY.has(first);
  if (isSingleVertical) {
    return ["center", first];
  }

  const isSwapped = VERTICAL_ONLY.has(first) || HORIZONTAL_ONLY.has(second);
  return isSwapped ? [second, first] : [first, second];
}

// `at left`, `at 30% 70%`, `at top right`: a keyword or percentage per axis.
/** The place the words after `at` name, as fractions of the box. */
export function parsePosition(words: string[]) {
  const [across = "", down = ""] = axisWords(words.map(word => word.toLowerCase()));
  const x = HORIZONTAL_SIDES.get(across) ?? parsePercent(across);
  const y = VERTICAL_SIDES.get(down) ?? parsePercent(down);
  const hasEveryAxis = x !== null && y !== null && words.length <= MAX_STOP_POSITIONS;
  if (!hasEveryAxis) {
    return fail(`expected a position of keywords (left, right, top, bottom, center) or percentages after "at", found "${words.join(" ")}"`);
  }

  return {
    isValid: true,
    point: {
      x,
      y
    }
  } as const;
}

interface RadialConfig {
  isCircle: boolean;
  size: string;
  radii: number[];
  words: string[];
}

// Which parts of the configuration a word has already given.
interface Seen {
  hasShape: boolean;
  hasSize: boolean;
}

// Takes one word of the configuration into `config`; the problem with it, or null.
function takeWord({ config, seen, word }: {
  config: RadialConfig;
  seen: Seen;
  word: string;
}) {
  const lower = word.toLowerCase();
  const percent = parsePercent(word);
  const isShape = SHAPE_KEYWORDS.has(lower) && !seen.hasShape;
  const isSize = SIZE_KEYWORDS.has(lower) && !seen.hasSize;
  const isLength = parseLength(word) !== null;
  const isRadius = percent !== null;
  if (isShape) {
    config.isCircle = lower === "circle";
    seen.hasShape = true;
    return null;
  }

  if (isSize) {
    config.size = lower;
    seen.hasSize = true;
    return null;
  }

  if (isRadius) {
    config.radii.push(percent);
    return null;
  }

  if (isLength) {
    return `"${word}" is not a radius WinUI can use (it maps a gradient to the element's size: use a percentage or a keyword such as closest-side)`;
  }

  return `expected a shape, a size or "at <position>", found "${word}"`;
}

function readRadialConfig(words: string[]) {
  const config: RadialConfig = {
    isCircle: false,
    size: "farthest-corner",
    radii: [],
    words: []
  };
  const seen: Seen = {
    hasShape: false,
    hasSize: false
  };
  for (const [index, word] of words.entries()) {
    const isPosition = word.toLowerCase() === "at";
    if (isPosition) {
      config.words = words.slice(index + 1);
      return config.words.length === 0 ? fail("expected a position after \"at\"") : config;
    }

    const problem = takeWord({
      config,
      seen,
      word
    });
    const hasProblem = problem !== null;
    if (hasProblem) {
      return fail(problem);
    }
  }

  const isSizedTwice = seen.hasSize && config.radii.length > 0;
  return isSizedTwice ? fail("expected a size keyword or percentages for the radii, not both") : config;
}

interface Radii {
  x: number;
  y: number;
}

/**
 * The radii a size keyword means, around a center given in fractions of `box`:
 * in the box's units, so a unit box gives the fractions a brush maps.
 */
export function radiiOf({ config, center, box }: {
  config: Pick<RadialConfig, "isCircle" | "size">;
  center: GradientPoint;
  box: {
    width: number;
    height: number;
  };
}) {
  const closest = {
    x: Math.min(center.x, 1 - center.x) * box.width,
    y: Math.min(center.y, 1 - center.y) * box.height
  };
  const farthest = {
    x: Math.max(center.x, 1 - center.x) * box.width,
    y: Math.max(center.y, 1 - center.y) * box.height
  };
  const ellipseRadii = new Map<string, Radii>([
    ["closest-side", closest],
    ["farthest-side", farthest],
    ["closest-corner", {
      x: closest.x * Math.SQRT2,
      y: closest.y * Math.SQRT2
    }],
    ["farthest-corner", {
      x: farthest.x * Math.SQRT2,
      y: farthest.y * Math.SQRT2
    }]
  ]);
  const circleRadii = new Map<string, number>([
    ["closest-side", Math.min(closest.x, closest.y)],
    ["farthest-side", Math.max(farthest.x, farthest.y)],
    ["closest-corner", Math.hypot(closest.x, closest.y)],
    ["farthest-corner", Math.hypot(farthest.x, farthest.y)]
  ]);
  const circle = circleRadii.get(config.size) ?? 0;
  return config.isCircle ? {
    x: circle,
    y: circle
  } : ellipseRadii.get(config.size) ?? closest;
}

function explicitRadii(config: RadialConfig) {
  const [across, down] = config.radii;
  const hasTwoRadii = config.radii.length === MAX_STOP_POSITIONS && across !== undefined && down !== undefined;
  const hasBothRadii = hasTwoRadii && !config.isCircle;
  return hasBothRadii ? {
    x: across,
    y: down
  } : null;
}

/** The arguments of a radial gradient. */
export function parseRadial(args: string[]) {
  const [first = "", ...rest] = args;
  const [firstWord = ""] = splitWords(first);
  const lowerWord = firstWord.toLowerCase();
  const isConfig = SHAPE_KEYWORDS.has(lowerWord) || SIZE_KEYWORDS.has(lowerWord) || lowerWord === "at" || parsePercent(firstWord) !== null || parseLength(firstWord) !== null;
  const config = isConfig ? readRadialConfig(splitWords(first)) : readRadialConfig([]);
  if (isFailure(config)) {
    return config;
  }

  const placement = config.words.length === 0 ? {
    isValid: true,
    point: {
      x: MIDDLE,
      y: MIDDLE
    }
  } as const : parsePosition(config.words);
  if (isFailure(placement)) {
    return placement;
  }

  const hasRadiiOfWrongCount = config.radii.length !== 0 && explicitRadii(config) === null;
  if (hasRadiiOfWrongCount) {
    return fail("expected two percentages for the radii of an ellipse (a circle's radius is a length, which WinUI cannot use)");
  }

  const stops = parseStops({ args: isConfig ? rest : args });
  if (isFailure(stops)) {
    return stops;
  }

  const center = point(placement.point);
  const written = explicitRadii(config);
  const radii = written ?? radiiOf({
    config,
    center,
    box: {
      width: 1,
      height: 1
    }
  });
  const hasNoArea = radii.x <= 0 || radii.y <= 0;
  if (hasNoArea) {
    return fail("the gradient's size is zero here (a radial gradient on the edge of the element with closest-side or closest-corner)");
  }

  const gradient: Gradient = stops.hasPixels ? {
    kind: GradientSpecKind.SIZED,
    spec: {
      kind: GradientSpecKind.RADIAL,
      center,
      isCircle: config.isCircle,
      size: config.size,
      radii: written,
      stops: stops.raw,
      isRepeating: false
    },
    warnings: []
  } : {
    kind: GradientSpecKind.RADIAL,
    center,
    radiusX: clean(radii.x),
    radiusY: clean(radii.y),
    stops: stops.stops,
    warnings: config.isCircle ? ["circle is a circle on a square element only (WinUI maps a gradient to the element's size, so it is an ellipse on any other)"] : []
  };
  return {
    isValid: true,
    gradient
  } as const;
}
