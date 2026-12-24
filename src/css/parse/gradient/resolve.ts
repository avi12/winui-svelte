import { radiiOf } from "./shapes/radial.ts";
import { repeating, withinSpan } from "./repeat.ts";
import { clean, GradientSpecKind, point } from "./shared.ts";
import type { BrushGradient } from "./shared.ts";
import type { SizedSpec } from "./spec.ts";
import { stopsAlong } from "./stops.ts";
import { lengthPixels } from "#src/css/parse/paint/clip/clip-length.js";
import type { Place } from "#src/css/parse/paint/clip/clip-length.js";

// A sized gradient on a box of a known size: a brush in the element's own
// pixels (MappingMode="Absolute"), so every angle and circle is CSS's exactly.

// A radius of nothing (a circle that touches its closest side) still has stops along it.
const SMALLEST_RADIUS = 0.01;

interface Box {
  readonly width: number;
  readonly height: number;
}

type LinearSpec = Extract<SizedSpec, { kind: typeof GradientSpecKind.LINEAR }>;
type RadialSpec = Extract<SizedSpec, { kind: typeof GradientSpecKind.RADIAL }>;

// The unit vector of the gradient line. A corner's line is the perpendicular of
// the diagonal between the two other corners, as CSS has it.
function directionOn({ direction, width, height }: Box & {
  direction: LinearSpec["direction"];
}) {
  const isAngle = direction.type === "angle";
  if (isAngle) {
    return direction;
  }

  const diagonal = Math.hypot(width, height);
  return {
    across: direction.x * height / diagonal,
    down: direction.y * width / diagonal
  };
}

function linearOn({ spec, width, height }: Box & {
  spec: LinearSpec;
}) {
  const { across, down } = directionOn({
    direction: spec.direction,
    width,
    height
  });
  const length = Math.abs(width * across) + Math.abs(height * down);
  const brush: BrushGradient = {
    kind: GradientSpecKind.LINEAR,
    start: point({
      x: (width - across * length) / 2,
      y: (height - down * length) / 2
    }),
    end: point({
      x: (width + across * length) / 2,
      y: (height + down * length) / 2
    }),
    stops: stopsAlong({
      stops: spec.stops,
      length
    }),
    warnings: [],
    mapping: "Absolute"
  };
  return brush;
}

function pointOn({ place, width, height }: Box & {
  place: Place;
}) {
  return point({
    x: lengthPixels({
      length: place.x,
      reference: width
    }),
    y: lengthPixels({
      length: place.y,
      reference: height
    })
  });
}

function radialOn({ spec, width, height }: Box & {
  spec: RadialSpec;
}) {
  const center = pointOn({
    place: spec.center,
    width,
    height
  });
  const radii = spec.radii === null ? radiiOf({
    config: spec,
    center,
    box: {
      width,
      height
    }
  }) : pointOn({
    place: spec.radii,
    width,
    height
  });
  const brush: BrushGradient = {
    kind: GradientSpecKind.RADIAL,
    center,
    radiusX: clean(Math.max(SMALLEST_RADIUS, radii.x)),
    radiusY: clean(Math.max(SMALLEST_RADIUS, radii.y)),
    stops: stopsAlong({
      stops: spec.stops,
      length: Math.max(SMALLEST_RADIUS, radii.x)
    }),
    warnings: [],
    mapping: "Absolute"
  };
  return brush;
}

// A repeating gradient with no span on this box is its last color, as in CSS.
function solid(gradient: BrushGradient) {
  const color = gradient.stops.at(-1)?.color ?? "";
  return {
    ...gradient,
    stops: [0, 1].map(offset => ({
      color,
      offset
    }))
  };
}

function brushOn({ spec, width, height }: Box & {
  spec: SizedSpec;
}) {
  const isLinear = spec.kind === GradientSpecKind.LINEAR;
  return isLinear ? linearOn({
    spec,
    width,
    height
  }) : radialOn({
    spec,
    width,
    height
  });
}

/** The brush's terms of a sized gradient on an element of this size, in px. */
export function resolveSized(input: Box & {
  spec: SizedSpec;
}) {
  const { spec } = input;
  const gradient = brushOn(input);
  if (!spec.isRepeating) {
    return withinSpan(gradient);
  }

  const repeated = repeating(gradient);
  return repeated.isValid ? repeated.gradient : solid(gradient);
}

// A line that runs right or down from the top left, with every stop in px,
// needs no size at all: its last stop is where it ends.
function fixedLine(spec: SizedSpec) {
  const isAnotherKind = spec.kind !== GradientSpecKind.LINEAR;
  if (isAnotherKind) {
    return null;
  }

  const { direction } = spec;
  const isCorner = direction.type !== "angle";
  if (isCorner) {
    return null;
  }

  const { across, down } = direction;
  const isFromOrigin = Math.max(across, down) === 1 && Math.min(across, down) === 0;
  const isEveryStopFixed = spec.stops.every(({ position }) => position === null || position.percent === 0);
  const hasLastPlace = spec.stops.at(-1)?.position !== null;
  const length = Math.max(...spec.stops.map(({ position }) => position?.pixels ?? 0));
  const isFixed = isFromOrigin && isEveryStopFixed && hasLastPlace && length > 0;
  return isFixed ? { length } : null;
}

// A center and radii in px need no size either.
function isFixedPlace(place: Place | null) {
  return place !== null && place.x.percent === 0 && place.y.percent === 0;
}

/**
 * The gradient of a spec that looks the same at every size, as a brush a Style
 * can hold; null when it must be painted from the element's size.
 */
export function sizeFree(spec: SizedSpec) {
  const line = fixedLine(spec);
  const isFixedEllipse = spec.kind === GradientSpecKind.RADIAL && isFixedPlace(spec.center) && isFixedPlace(spec.radii);
  const isSized = line === null && !isFixedEllipse;
  if (isSized) {
    return null;
  }

  const gradient = brushOn({
    spec,
    width: line?.length ?? 1,
    height: line?.length ?? 1
  });
  return spec.isRepeating ? repeating(gradient) : {
    isValid: true,
    gradient: withinSpan(gradient)
  } as const;
}
