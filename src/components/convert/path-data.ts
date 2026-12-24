import { DerivedMap } from "#src/runtime/derived-map.js";
import { ArcSegment, BezierSegment, FillRule, LineSegment, PathFigure, PathGeometry, QuadraticBezierSegment, SweepDirection } from "#src/components/generated/bindings.js";
import { PathCommandKind } from "#src/css/parse/math/path-scanner.js";
import type { PathCommand } from "#src/css/parse/math/svg-path.js";
import { parsePathData } from "#src/css/parse/math/svg-path.js";

// Path data as commands, by its text: an animated path sets the same strings
// again and again, and each use builds a geometry of its own, since WinUI lets a
// geometry belong to one Path.

interface ParsedPath {
  readonly fillRule: FillRule;
  readonly commands: readonly PathCommand[];
}

const CACHE_LIMIT = 512;

// XAML's path data may start with the fill rule, `F0` (even-odd) or `F1` (nonzero).
const FILL_RULE_PREFIX = /^\s*F\s*(?<rule>[01])/u;

const parsedByText = new DerivedMap<string, ParsedPath | null>();

function parse(text: string) {
  const prefix = FILL_RULE_PREFIX.exec(text);
  const isNonzero = prefix?.groups?.["rule"] === "1";
  const parsed = parsePathData(prefix === null ? text : text.slice(prefix[0].length));
  return parsed.isValid ? {
    fillRule: isNonzero ? FillRule.Nonzero : FillRule.EvenOdd,
    commands: parsed.commands
  } : null;
}

function parsedOf(text: string) {
  const known = parsedByText.get(text);
  if (known !== undefined) {
    return known;
  }

  const isFull = parsedByText.size >= CACHE_LIMIT;
  const [oldest] = parsedByText.keys();
  if (isFull && oldest !== undefined) {
    parsedByText.delete(oldest);
  }

  const parsed = parse(text);
  parsedByText.set(text, parsed);
  return parsed;
}

function pointOf({ x, y }: {
  x: number;
  y: number;
}) {
  return {
    x,
    y
  };
}

function segmentOf(command: PathCommand) {
  switch (command.kind) {
    case PathCommandKind.LINE: {
      const segment = new LineSegment();
      segment.point = pointOf(command);
      return segment;
    }
    case PathCommandKind.CUBIC: {
      const segment = new BezierSegment();
      segment.point1 = {
        x: command.x1,
        y: command.y1
      };
      segment.point2 = {
        x: command.x2,
        y: command.y2
      };
      segment.point3 = pointOf(command);
      return segment;
    }
    case PathCommandKind.QUADRATIC: {
      const segment = new QuadraticBezierSegment();
      segment.point1 = {
        x: command.x1,
        y: command.y1
      };
      segment.point2 = pointOf(command);
      return segment;
    }
    case PathCommandKind.ARC: {
      const segment = new ArcSegment();
      segment.point = pointOf(command);
      segment.size = {
        width: command.radiusX,
        height: command.radiusY
      };
      segment.rotationAngle = command.rotation;
      segment.isLargeArc = command.isLarge;
      segment.sweepDirection = command.isSweep ? SweepDirection.Clockwise : SweepDirection.Counterclockwise;
      return segment;
    }
    default:
      return null;
  }
}

function figureAt({ geometry, start }: {
  geometry: PathGeometry;
  start: {
    x: number;
    y: number;
  };
}) {
  const figure = new PathFigure();
  figure.startPoint = start;
  geometry.figures.append(figure);
  return figure;
}

function geometryOfParsed({ fillRule, commands }: ParsedPath) {
  const geometry = new PathGeometry();
  geometry.fillRule = fillRule;
  let figure: PathFigure | null = null;
  // After a close, a command with no move starts a figure where the last began.
  let start = {
    x: 0,
    y: 0
  };
  for (const command of commands) {
    const isMove = command.kind === PathCommandKind.MOVE;
    if (isMove) {
      start = pointOf(command);
      figure = figureAt({
        geometry,
        start
      });
      continue;
    }

    const isClose = command.kind === PathCommandKind.CLOSE;
    if (isClose) {
      if (figure !== null) {
        figure.isClosed = true;
      }

      figure = null;
      continue;
    }

    const segment = segmentOf(command);
    if (segment === null) {
      continue;
    }

    figure ??= figureAt({
      geometry,
      start
    });
    figure.segments.append(segment);
  }

  return geometry;
}

/**
 * The geometry of path data built from its commands, without XAML's parser;
 * null when the data is beyond the SVG grammar the parser knows, for XAML to
 * read instead.
 */
export function pathGeometryOf(text: string) {
  const parsed = parsedOf(text);
  return parsed === null ? null : geometryOfParsed(parsed);
}
