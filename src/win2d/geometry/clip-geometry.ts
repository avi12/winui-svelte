import { PathCommandKind } from "#src/css/parse/math/path-scanner.js";
import { boxOutline } from "#src/css/parse/paint/clip/corner-curves.js";
import { ClipKind } from "#src/css/parse/paint/clip-resolve.js";
import { FillRule } from "#src/win2d/context-2d/names.js";
import { geometryOfCommands } from "./path-geometry.ts";
import { sharedDevice } from "#src/win2d/canvas/resources.js";
import type { ResolvedClip } from "#src/css/parse/paint/clip-shapes.js";
import type { PathCommand, Point } from "#src/css/parse/math/path-scanner.js";
import { rectangleCommands } from "./rectangle-commands.ts";
import { CanvasGeometryCombine } from "#winui/microsoft/graphics/canvas/geometry/CanvasGeometryCombine";
import { CompositionPath } from "#winui/microsoft/ui/composition/CompositionPath";
import type { Compositor } from "#winui/microsoft/ui/composition/Compositor";
import { IGeometrySource2D } from "#winui/windows/graphics/IGeometrySource2D";

// A clip-path shape as a Composition clip: Visual.Clip is a CompositionClip, and
// a CompositionGeometricClip takes any geometry, where UIElement.Clip takes only a
// RectangleGeometry. A circle, an ellipse and a rounded rectangle are Composition's
// own geometries; a polygon, a path or corners that differ are a path made by Win2D.

const IDENTITY = {
  m11: 1,
  m12: 0,
  m21: 0,
  m22: 1,
  m31: 0,
  m32: 0
};

/** A rectangle in px. */
export interface Rectangle {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

/** Where the clipped visual's top left is, in the visual that carries the clip. */
export interface ClipOffset {
  x: number;
  y: number;
}

type Corner = Extract<ResolvedClip, { kind: typeof ClipKind.ROUNDED }>["radii"][number];

function hasEqualCorners(radii: readonly Corner[]) {
  const [first] = radii;
  return radii.every(corner => corner.x === first?.x && corner.y === first?.y);
}

function polygonCommands([first, ...rest]: readonly Point[]) {
  return first === undefined ? [] : [
    {
      kind: PathCommandKind.MOVE,
      ...first
    },
    ...rest.map(point => ({
      kind: PathCommandKind.LINE,
      ...point
    }) as const),
    { kind: PathCommandKind.CLOSE }
  ] as const satisfies readonly PathCommand[];
}

// An ellipse as its two halves.
function ellipseCommands({ x, y, radiusX, radiusY }: Extract<ResolvedClip, { kind: typeof ClipKind.ELLIPSE }>) {
  const [left, right] = [x - radiusX, x + radiusX];
  function half(end: number) {
    return {
      kind: PathCommandKind.ARC,
      radiusX,
      radiusY,
      rotation: 0,
      isLarge: false,
      isSweep: true,
      x: end,
      y
    } as const satisfies PathCommand;
  }

  return [
    {
      kind: PathCommandKind.MOVE,
      x: left,
      y
    },
    half(right),
    half(left),
    { kind: PathCommandKind.CLOSE }
  ] as const satisfies readonly PathCommand[];
}

function pathGeometry({ compositor, commands, rule }: {
  compositor: Compositor;
  commands: readonly PathCommand[];
  rule: FillRule;
}) {
  const canvasGeometry = geometryOfCommands({
    creator: sharedDevice(),
    commands,
    rule
  });
  return compositor.createPathGeometry(new CompositionPath(canvasGeometry.as(IGeometrySource2D)));
}

/** The Composition geometry of a shape in pixels. */
export function compositionGeometry({ compositor, shape }: {
  compositor: Compositor;
  shape: ResolvedClip;
}) {
  const isEllipse = shape.kind === ClipKind.ELLIPSE;
  if (isEllipse) {
    const ellipse = compositor.createEllipseGeometry();
    ellipse.center = {
      x: shape.x,
      y: shape.y
    };
    ellipse.radius = {
      x: shape.radiusX,
      y: shape.radiusY
    };
    return ellipse;
  }

  const isPolygon = shape.kind === ClipKind.POLYGON;
  if (isPolygon) {
    return pathGeometry({
      compositor,
      rule: shape.rule,
      commands: polygonCommands(shape.points)
    });
  }

  const isPath = shape.kind === ClipKind.PATH;
  if (isPath) {
    return pathGeometry({
      compositor,
      commands: shape.commands,
      rule: shape.rule
    });
  }

  const [corner] = shape.radii;
  const isRectangle = shape.radii.every(radius => radius.x === 0 && radius.y === 0);
  if (isRectangle) {
    const rectangle = compositor.createRectangleGeometry();
    rectangle.offset = {
      x: shape.x,
      y: shape.y
    };
    rectangle.size = {
      x: shape.width,
      y: shape.height
    };
    return rectangle;
  }

  const isUniform = hasEqualCorners(shape.radii) && corner !== undefined;
  if (isUniform) {
    const rounded = compositor.createRoundedRectangleGeometry();
    rounded.offset = {
      x: shape.x,
      y: shape.y
    };
    rounded.size = {
      x: shape.width,
      y: shape.height
    };
    rounded.cornerRadius = {
      x: corner.x,
      y: corner.y
    };
    return rounded;
  }

  return pathGeometry({
    compositor,
    commands: boxOutline({
      ...shape,
      curvatures: []
    }),
    rule: FillRule.NONZERO
  });
}

function shiftedCommand({ command, offset }: {
  command: PathCommand;
  offset: ClipOffset;
}) {
  const isClose = command.kind === PathCommandKind.CLOSE;
  if (isClose) {
    return command;
  }

  const moved = {
    ...command,
    x: command.x + offset.x,
    y: command.y + offset.y
  };
  const isCurve = command.kind === PathCommandKind.CUBIC || command.kind === PathCommandKind.QUADRATIC;
  if (!isCurve) {
    return moved;
  }

  return {
    ...moved,
    x1: command.x1 + offset.x,
    y1: command.y1 + offset.y,
    ...command.kind === PathCommandKind.CUBIC ? {
      x2: command.x2 + offset.x,
      y2: command.y2 + offset.y
    } : {}
  };
}

// The shape moved by `offset`.
function shifted({ shape, offset }: {
  shape: ResolvedClip;
  offset: ClipOffset;
}) {
  function move(point: ClipOffset) {
    return {
      x: point.x + offset.x,
      y: point.y + offset.y
    };
  }

  const isPolygon = shape.kind === ClipKind.POLYGON;
  if (isPolygon) {
    return {
      ...shape,
      points: shape.points.map(move)
    } satisfies ResolvedClip;
  }

  const isPath = shape.kind === ClipKind.PATH;
  if (isPath) {
    return {
      ...shape,
      commands: shape.commands.map(command => shiftedCommand({
        command,
        offset
      }))
    } satisfies ResolvedClip;
  }

  return {
    ...shape,
    ...move(shape)
  } satisfies ResolvedClip;
}

// The outline of any shape as path commands.
function outlineOf(shape: ResolvedClip) {
  switch (shape.kind) {
    case ClipKind.PATH:
      return shape.commands;
    case ClipKind.POLYGON:
      return polygonCommands(shape.points);
    case ClipKind.ELLIPSE:
      return ellipseCommands(shape);
    default:
      return boxOutline({
        ...shape,
        curvatures: []
      });
  }
}

// The part of the shape that is inside a rectangle.
function cutGeometry({ compositor, shape, within }: {
  compositor: Compositor;
  shape: ResolvedClip;
  within: Rectangle;
}) {
  const creator = sharedDevice();
  const [whole, box] = [
    geometryOfCommands({
      creator,
      commands: outlineOf(shape),
      rule: "rule" in shape ? shape.rule : FillRule.NONZERO
    }),
    geometryOfCommands({
      creator,
      commands: rectangleCommands(within)
    })
  ];
  const cut = whole.combineWith(box, IDENTITY, CanvasGeometryCombine.Intersect);
  return compositor.createPathGeometry(new CompositionPath(cut.as(IGeometrySource2D)));
}

/**
 * A clip of the shape (in pixels of the element), moved by `offset` for a
 * visual whose top left is not the element's, and kept within a rectangle of
 * the visual where one is given.
 */
export function createGeometricClip({ compositor, shape, offset, within }: {
  compositor: Compositor;
  shape: ResolvedClip;
  offset: ClipOffset;
  within?: Rectangle | undefined;
}) {
  const moved = shifted({
    shape,
    offset
  });
  return compositor.createGeometricClip(
           within === undefined ? compositionGeometry({
    compositor,
    shape: moved
  }) : cutGeometry({
    compositor,
    shape: moved,
    within
  })
         );
}
