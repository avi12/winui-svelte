import { type PathCommand, PathCommandKind } from "#src/css/parse/math/path-scanner.js";
import { ClipKind } from "#src/css/parse/paint/clip-resolve.js";
import type { ResolvedClip } from "#src/css/parse/paint/clip-shapes.js";

// The outline of a basic shape as the commands of a path, which an element on it follows.

function polygonCommands({ points }: Extract<ResolvedClip, { kind: typeof ClipKind.POLYGON }>) {
  const lines = points.map(({ x, y }, i) => {
    const isFirst = i === 0;
    return {
      kind: isFirst ? PathCommandKind.MOVE : PathCommandKind.LINE,
      x,
      y
    } as const;
  });
  return [...lines, { kind: PathCommandKind.CLOSE }] satisfies PathCommand[];
}

/** The outline of a resolved shape as path commands, from its top left clockwise; none for an ellipse. */
export function outlineCommands(clip: ResolvedClip) {
  switch (clip.kind) {
    case ClipKind.PATH:
      return clip.commands;
    case ClipKind.POLYGON:
      return polygonCommands(clip);
    case ClipKind.ROUNDED:
      return roundedCommands(clip);
    case ClipKind.ELLIPSE:
      return [];
  }
}

const NO_CORNER = {
  x: 0,
  y: 0
};

function roundedCommands({ x, y, width, height, radii }: Extract<ResolvedClip, { kind: typeof ClipKind.ROUNDED }>) {
  const [topLeft = NO_CORNER, topRight = NO_CORNER, bottomRight = NO_CORNER, bottomLeft = NO_CORNER] = radii;
  const right = x + width;
  const bottom = y + height;
  const sides = [
    [{
      x: right - topRight.x,
      y
    }, topRight, {
      x: right,
      y: y + topRight.y
    }],
    [{
      x: right,
      y: bottom - bottomRight.y
    }, bottomRight, {
      x: right - bottomRight.x,
      y: bottom
    }],
    [{
      x: x + bottomLeft.x,
      y: bottom
    }, bottomLeft, {
      x,
      y: bottom - bottomLeft.y
    }],
    [{
      x,
      y: y + topLeft.y
    }, topLeft, {
      x: x + topLeft.x,
      y
    }]
  ] as const;
  return [
    {
      kind: PathCommandKind.MOVE,
      x: x + topLeft.x,
      y
    },
    ...sides.flatMap(([side, corner, end]) => [
      {
        kind: PathCommandKind.LINE,
        ...side
      } as const,
      {
        kind: PathCommandKind.ARC,
        radiusX: corner.x,
        radiusY: corner.y,
        rotation: 0,
        isLarge: false,
        isSweep: true,
        ...end
      } as const
    ])
  ] satisfies PathCommand[];
}
