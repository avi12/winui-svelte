import { radiiOf } from "./shapes/radial.ts";
import { along, repeating } from "./repeat.ts";
import { clean, GradientSpecKind, point } from "./shared.ts";
import type { BrushGradient } from "./shared.ts";
import type { SizedSpec } from "./spec.ts";
import { stopsAlong } from "./stops.ts";

// A sized gradient on a box of a known size: a brush in the element's own
// pixels (MappingMode="Absolute"), so every angle and circle is CSS's exactly.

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

function radialOn({ spec, width, height }: Box & {
  spec: RadialSpec;
}) {
  const radii = spec.radii === null ? radiiOf({
    config: spec,
    center: spec.center,
    box: {
      width,
      height
    }
  }) : {
    x: spec.radii.x * width,
    y: spec.radii.y * height
  };
  const brush: BrushGradient = {
    kind: GradientSpecKind.RADIAL,
    center: point({
      x: spec.center.x * width,
      y: spec.center.y * height
    }),
    radiusX: clean(radii.x),
    radiusY: clean(radii.y),
    stops: stopsAlong({
      stops: spec.stops,
      length: radii.x
    }),
    warnings: [],
    mapping: "Absolute"
  };
  return brush;
}

// A stop past the end of the line (a px position longer than the element): the
// line is stretched to it, so that every offset stays between 0 and 1.
function withinOffsets(gradient: BrushGradient) {
  const reach = gradient.stops.at(-1)?.offset ?? 1;
  const isWithin = reach <= 1;
  if (isWithin) {
    return gradient;
  }

  const stops = gradient.stops.map(({ color, offset }) => ({
    color,
    offset: clean(offset / reach)
  }));
  const isLinear = gradient.kind === GradientSpecKind.LINEAR;
  const stretched: BrushGradient = isLinear ? {
    ...gradient,
    end: along({
      from: gradient.start,
      to: gradient.end,
      share: reach
    }),
    stops
  } : {
    ...gradient,
    radiusX: clean(gradient.radiusX * reach),
    radiusY: clean(gradient.radiusY * reach),
    stops
  };
  return stretched;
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

/** The brush's terms of a sized gradient on an element of this size, in px. */
export function resolveSized({ spec, width, height }: Box & {
  spec: SizedSpec;
}) {
  const isLinear = spec.kind === GradientSpecKind.LINEAR;
  const gradient = isLinear ? linearOn({
    spec,
    width,
    height
  }) : radialOn({
    spec,
    width,
    height
  });
  if (!spec.isRepeating) {
    return withinOffsets(gradient);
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
  const isEveryStopFixed = spec.stops.every(({ position, isPixels }) => position === null || position === 0 || isPixels);
  const hasLastPlace = spec.stops.at(-1)?.position !== null;
  const length = Math.max(...spec.stops.map(({ position }) => position ?? 0));
  const isFixed = isFromOrigin && isEveryStopFixed && hasLastPlace && length > 0;
  return isFixed ? {
    spec,
    length
  } : null;
}

/**
 * The gradient of a spec that looks the same at every size, as a brush a Style
 * can hold; null when it must be painted from the element's size.
 */
export function sizeFree(spec: SizedSpec) {
  const line = fixedLine(spec);
  const isSized = line === null;
  if (isSized) {
    return null;
  }

  const gradient = linearOn({
    spec: line.spec,
    width: line.length,
    height: line.length
  });
  return line.spec.isRepeating ? repeating(gradient) : {
    isValid: true,
    gradient
  } as const;
}
