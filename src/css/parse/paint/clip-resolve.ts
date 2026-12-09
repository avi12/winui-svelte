import type { FillRule } from "#src/win2d/context-2d/names.js";
import type { PathCommand } from "#src/css/parse/math/svg-path.js";
import type { ClipShape, Length , RADIUS} from "./clip-shapes.ts";

import type { z } from "zod";
import { parsePathData } from "#src/css/parse/math/svg-path.js";

/** The shapes of a CSS clip path, as written and as resolved. */
export const ClipKind = {
  INSET: "inset",
  CIRCLE: "circle",
  ELLIPSE: "ellipse",
  POLYGON: "polygon",
  PATH: "path",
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
    readonly radii: readonly {
      readonly x: number;
      readonly y: number;
    }[];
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

function lengthPixels({ length, reference }: {
  length: Length;
  reference: number;
}) {
  return length.isPercent ? length.value / PERCENT_SCALE * reference : length.value;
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

  return lengthPixels({
    length: radius,
    reference
  });
}

function cornerRadii({ shape, width, height }: {
  shape: Extract<ClipShape, { kind: typeof ClipKind.INSET }>;
  width: number;
  height: number;
}) {
  return Array.from({ length: CORNERS }, (_unused, iCorner) => ({
    x: lengthPixels({
      length: shape.radiiX[iCorner] ?? ZERO,
      reference: width
    }),
    y: lengthPixels({
      length: shape.radiiY[iCorner] ?? ZERO,
      reference: height
    })
  }));
}

/**
 * The shape against the size of the element it clips, in pixels: percentages
 * are of the width, the height (a circle's radius: of the root of the mean of
 * their squares), and `closest-side` and `farthest-side` of the center.
 */
export function resolveClipShape({ shape, width, height }: {
  shape: ClipShape;
  width: number;
  height: number;
}) {
  const isPolygon = shape.kind === ClipKind.POLYGON;
  if (isPolygon) {
    return {
      kind: ClipKind.POLYGON,
      rule: shape.rule,
      points: shape.points.map(point => ({
        x: lengthPixels({
          length: point.x,
          reference: width
        }),
        y: lengthPixels({
          length: point.y,
          reference: height
        })
      }))
    } satisfies ResolvedClip;
  }

  const isPath = shape.kind === ClipKind.PATH;
  if (isPath) {
    const result = parsePathData(shape.data);
    return {
      kind: ClipKind.PATH,
      rule: shape.rule,
      commands: result.isValid ? result.commands : []
    } satisfies ResolvedClip;
  }

  const isInset = shape.kind === ClipKind.INSET;
  if (isInset) {
    const [top, right, bottom, left] = [
      lengthPixels({
        length: shape.top,
        reference: height
      }),
      lengthPixels({
        length: shape.right,
        reference: width
      }),
      lengthPixels({
        length: shape.bottom,
        reference: height
      }),
      lengthPixels({
        length: shape.left,
        reference: width
      })
    ];
    return {
      kind: ClipKind.ROUNDED,
      x: left,
      y: top,
      width: Math.max(0, width - left - right),
      height: Math.max(0, height - top - bottom),
      radii: cornerRadii({
        shape,
        width,
        height
      })
    } satisfies ResolvedClip;
  }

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
  const diagonal = Math.sqrt((width * width + height * height) / 2);
  const isCircle = shape.kind === ClipKind.CIRCLE;
  if (isCircle) {
    const radius = radiusPixels({
      radius: shape.radius,
      reference: diagonal,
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


export const CORNERS = 4;

export const ZERO: Length = {
  value: 0,
  isPercent: false
};

export const PERCENT_SCALE = 100;
