import { PathCommandKind } from "#src/css/parse/math/path-scanner.js";
import type { PathCommand } from "#src/css/parse/math/svg-path.js";
import type { Point } from "#src/css/parse/math/path-scanner.js";

/** The closed outline of a rectangle, clockwise from its top left. */
export function rectangleCommands({ x, y, width, height }: {
  x: number;
  y: number;
  width: number;
  height: number;
}) {
  return [
    {
      kind: PathCommandKind.MOVE,
      x,
      y
    },
    {
      kind: PathCommandKind.LINE,
      x: x + width,
      y
    },
    {
      kind: PathCommandKind.LINE,
      x: x + width,
      y: y + height
    },
    {
      kind: PathCommandKind.LINE,
      x,
      y: y + height
    },
    { kind: PathCommandKind.CLOSE }
  ] as const satisfies readonly PathCommand[];
}

/** The closed outline of an ellipse, as its two halves. */
export function ellipseCommands({ center, radiusX, radiusY }: {
  readonly center: Point;
  readonly radiusX: number;
  readonly radiusY: number;
}) {
  function arcTo(x: number) {
    return {
      kind: PathCommandKind.ARC,
      radiusX,
      radiusY,
      rotation: 0,
      isLarge: false,
      isSweep: true,
      x,
      y: center.y
    } satisfies PathCommand;
  }

  return [
    {
      kind: PathCommandKind.MOVE,
      x: center.x - radiusX,
      y: center.y
    },
    arcTo(center.x + radiusX),
    arcTo(center.x - radiusX),
    { kind: PathCommandKind.CLOSE }
  ] satisfies PathCommand[];
}
