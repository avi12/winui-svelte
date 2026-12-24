import type { FillRule } from "#src/win2d/context-2d/names.js";
import type { PathCommand } from "#src/css/parse/math/svg-path.js";
import type { ClipShape, RADIUS } from "./clip-shapes.ts";
import type { z } from "zod";
import { boxOutline, fittedRadii } from "./clip/corner-curves.ts";
import type { CornerRadius } from "./clip/corner-curves.ts";
import { diagonalOf, lengthPixels, ZERO } from "./clip/clip-length.ts";
import { parsePathData } from "#src/css/parse/math/svg-path.js";
import { resolveShapeCommands } from "./clip/shape-schema.ts";
import { roundedPolygon } from "./clip/round-polygon.ts";

/** The shapes of a CSS clip path, as written and as resolved. */
export const ClipKind = {
  /** A geometry box alone, with the element's own corners */
  BOX: "box",
  /** `corner-shape`: the box with a curve of its own at each corner */
  CORNERS: "corners",
  INSET: "inset",
  CIRCLE: "circle",
  ELLIPSE: "ellipse",
  POLYGON: "polygon",
  PATH: "path",
  SHAPE: "shape",
  ROUNDED: "rounded"
} as const;

/** The shapes of a CSS clip path, as written and as resolved. */
export type ClipKind = (typeof ClipKind)[keyof typeof ClipKind];


/** A shape in pixels of the element it clips, ready to be drawn. */
export type ResolvedClip =
  | {
    readonly kind: typeof ClipKind.ELLIPSE;
    readonly x: number;
    readonly y: number;
    readonly radiusX: number;
    readonly radiusY: number;
  }
  | {
    readonly kind: typeof ClipKind.ROUNDED;
    readonly x: number;
    readonly y: number;
    readonly width: number;
    readonly height: number;
    /** The corners, from the top left clockwise. */
    readonly radii: readonly CornerRadius[];
  }
  | {
    readonly kind: typeof ClipKind.POLYGON;
    readonly rule: FillRule;
    readonly points: readonly {
      readonly x: number;
      readonly y: number;
    }[];
  }
  | {
    readonly kind: typeof ClipKind.PATH;
    readonly rule: FillRule;
    readonly commands: readonly PathCommand[];
  };

interface Box {
  readonly width: number;
  readonly height: number;
}

// A circle or ellipse radius along one axis (a percentage is of that axis' size).
function radiusPixels({ radius, reference, closest, farthest }: {
  radius: z.infer<typeof RADIUS>;
  reference: number;
  closest: number;
  farthest: number;
}) {
  const isClosest = radius === "closest-side";
  if (isClosest) {
    return closest;
  }

  const isFarthest = radius === "farthest-side";
  if (isFarthest) {
    return farthest;
  }

  return Math.max(
    0, lengthPixels({
      length: radius,
      reference
    })
  );
}

function resolveInset({ shape, width, height }: Box & {
  shape: Extract<ClipShape, { kind: typeof ClipKind.INSET }>;
}) {
  const [left, right] = [shape.left, shape.right].map(length => lengthPixels({
    length,
    reference: width
  }));
  const [top, bottom] = [shape.top, shape.bottom].map(length => lengthPixels({
    length,
    reference: height
  }));
  const box = {
    width: Math.max(0, width - (left ?? 0) - (right ?? 0)),
    height: Math.max(0, height - (top ?? 0) - (bottom ?? 0))
  };
  return {
    kind: ClipKind.ROUNDED,
    x: left ?? 0,
    y: top ?? 0,
    ...box,
    radii: fittedRadii({
      radii: Array.from({ length: CORNER_COUNT }, (_unused, iCorner) => ({
        x: lengthPixels({
          length: shape.radiiX[iCorner] ?? ZERO,
          reference: width
        }),
        y: lengthPixels({
          length: shape.radiiY[iCorner] ?? ZERO,
          reference: height
        })
      })),
      ...box
    })
  } satisfies ResolvedClip;
}

function resolvePolygon({ shape, width, height }: Box & {
  shape: Extract<ClipShape, { kind: typeof ClipKind.POLYGON }>;
}) {
  const points = shape.points.map(point => ({
    x: lengthPixels({
      length: point.x,
      reference: width
    }),
    y: lengthPixels({
      length: point.y,
      reference: height
    })
  }));
  const isRounded = shape.radius > 0;
  return isRounded ? {
    kind: ClipKind.PATH,
    rule: shape.rule,
    commands: roundedPolygon({
      points,
      radius: shape.radius
    })
  } satisfies ResolvedClip : {
    kind: ClipKind.POLYGON,
    rule: shape.rule,
    points
  } satisfies ResolvedClip;
}

function resolveEllipse({ shape, width, height }: Box & {
  shape: Extract<ClipShape, { kind: typeof ClipKind.CIRCLE | typeof ClipKind.ELLIPSE }>;
}) {
  const [x, y] = [
    lengthPixels({
      length: shape.center.x,
      reference: width
    }),
    lengthPixels({
      length: shape.center.y,
      reference: height
    })
  ];
  const sides = {
    x: [Math.min(x, width - x), Math.max(x, width - x)],
    y: [Math.min(y, height - y), Math.max(y, height - y)]
  };
  const isCircle = shape.kind === ClipKind.CIRCLE;
  if (isCircle) {
    const radius = radiusPixels({
      radius: shape.radius,
      reference: diagonalOf({
        width,
        height
      }),
      closest: Math.min(...sides.x, ...sides.y),
      farthest: Math.max(...sides.x, ...sides.y)
    });
    return {
      kind: ClipKind.ELLIPSE,
      x,
      y,
      radiusX: radius,
      radiusY: radius
    } satisfies ResolvedClip;
  }

  return {
    kind: ClipKind.ELLIPSE,
    x,
    y,
    radiusX: radiusPixels({
      radius: shape.radiusX,
      reference: width,
      closest: sides.x[0] ?? 0,
      farthest: sides.x[1] ?? 0
    }),
    radiusY: radiusPixels({
      radius: shape.radiusY,
      reference: height,
      closest: sides.y[0] ?? 0,
      farthest: sides.y[1] ?? 0
    })
  } satisfies ResolvedClip;
}

/**
 * The shape against the size of the box it is measured in, in pixels:
 * percentages are of the width, the height (a circle's radius: of the root of
 * the mean of their squares), and `closest-side` and `farthest-side` of the
 * center. `radii` are the box's own corners, which a geometry box alone keeps.
 */
export function resolveClipShape({ shape, width, height, radii = [] }: {
  shape: ClipShape;
  width: number;
  height: number;
  radii?: readonly CornerRadius[];
}) {
  const box = {
    width,
    height
  };
  switch (shape.kind) {
    case ClipKind.BOX:
      return {
        kind: ClipKind.ROUNDED,
        x: 0,
        y: 0,
        ...box,
        radii: fittedRadii({
          radii,
          ...box
        })
      } satisfies ResolvedClip;
    case ClipKind.CORNERS:
      return {
        kind: ClipKind.PATH,
        rule: "nonzero",
        commands: boxOutline({
          x: 0,
          y: 0,
          ...box,
          radii: fittedRadii({
            radii: shape.radii.map(radius => ({
              x: radius,
              y: radius
            })),
            ...box
          }),
          curvatures: shape.curvatures
        })
      } satisfies ResolvedClip;
    case ClipKind.POLYGON:
      return resolvePolygon({
        shape,
        ...box
      });
    case ClipKind.SHAPE:
      return {
        kind: ClipKind.PATH,
        rule: shape.rule,
        commands: resolveShapeCommands({
          commands: shape.commands,
          ...box
        })
      } satisfies ResolvedClip;
    case ClipKind.PATH: {
      const result = parsePathData(shape.data);
      return {
        kind: ClipKind.PATH,
        rule: shape.rule,
        commands: result.isValid ? result.commands : []
      } satisfies ResolvedClip;
    }
    case ClipKind.INSET:
      return resolveInset({
        shape,
        ...box
      });
    default:
      return resolveEllipse({
        shape,
        ...box
      });
  }
}

export const CORNER_COUNT = 4;
