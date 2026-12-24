import { diagonalOf, LENGTH, lengthPixels } from "./clip-length.ts";
import type { Length } from "./clip-length.ts";
import { PathCommandKind } from "#src/css/parse/math/path-scanner.js";
import type { PathCommand } from "#src/css/parse/math/path-scanner.js";
import { z } from "zod";

// The commands of a `shape()` as they travel to a window, and what they are
// once the size of the box is known.

const END = {
  x: LENGTH,
  y: LENGTH
};
const FIRST_CONTROL = {
  x1: LENGTH,
  y1: LENGTH
};

/** One command of a `shape()`, with every coordinate absolute. */
export const SHAPE_COMMAND = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal(PathCommandKind.MOVE),
    ...END
  }),
  z.object({
    kind: z.literal(PathCommandKind.LINE),
    ...END
  }),
  z.object({
    kind: z.literal(PathCommandKind.QUADRATIC),
    ...FIRST_CONTROL,
    ...END
  }),
  z.object({
    kind: z.literal(PathCommandKind.CUBIC),
    ...FIRST_CONTROL,
    x2: LENGTH,
    y2: LENGTH,
    ...END
  }),
  z.object({
    kind: z.literal(PathCommandKind.ARC),
    radiusX: LENGTH,
    /** Null for a circle's one radius, whose percentage is of the diagonal. */
    radiusY: LENGTH.nullable(),
    rotation: z.number(),
    isLarge: z.boolean(),
    isSweep: z.boolean(),
    ...END
  }),
  z.object({ kind: z.literal(PathCommandKind.CLOSE) })
]);

/** One command of a `shape()`, with every coordinate absolute. */
export type ShapeCommand = z.infer<typeof SHAPE_COMMAND>;

/** The commands with their coordinates in px of a box of this size. */
export function resolveShapeCommands({ commands, width, height }: {
  commands: readonly ShapeCommand[];
  width: number;
  height: number;
}) {
  function across(length: Length) {
    return lengthPixels({
      length,
      reference: width
    });
  }

  function down(length: Length) {
    return lengthPixels({
      length,
      reference: height
    });
  }

  return commands.map(command => {
    switch (command.kind) {
      case PathCommandKind.CLOSE:
        return command;
      case PathCommandKind.QUADRATIC:
        return {
          kind: command.kind,
          x1: across(command.x1),
          y1: down(command.y1),
          x: across(command.x),
          y: down(command.y)
        } satisfies PathCommand;
      case PathCommandKind.CUBIC:
        return {
          kind: command.kind,
          x1: across(command.x1),
          y1: down(command.y1),
          x2: across(command.x2),
          y2: down(command.y2),
          x: across(command.x),
          y: down(command.y)
        } satisfies PathCommand;
      case PathCommandKind.ARC: {
        const radius = lengthPixels({
          length: command.radiusX,
          reference: command.radiusY === null ? diagonalOf({
            width,
            height
          }) : width
        });
        return {
          ...command,
          radiusX: radius,
          radiusY: command.radiusY === null ? radius : down(command.radiusY),
          x: across(command.x),
          y: down(command.y)
        } satisfies PathCommand;
      }
      default:
        return {
          kind: command.kind,
          x: across(command.x),
          y: down(command.y)
        } satisfies PathCommand;
    }
  });
}
