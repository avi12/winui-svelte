import { PathCommandKind } from "#src/css/parse/math/path-scanner.js";
import type { PathCommand } from "#src/css/parse/math/svg-path.js";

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
