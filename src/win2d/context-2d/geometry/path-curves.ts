import type { Segment } from "./path-segments.ts";
import type { Vector2 } from "#winui/microsoft/graphics/canvas/CanvasDrawingSession";
import { SegmentKind } from "./path-segments.ts";
import { COLLINEAR_TOLERANCE, FULL_TURN } from "./path-segments.ts";
import { arcCubics, ellipsePoint, sweepBetween } from "./arc-math.ts";
import { PathBase } from "#src/win2d/context-2d/geometry/path-base.js";

/** The curves of a path. */
export class PathCurves extends PathBase {
  /** Adds a cubic Bezier curve. */
  bezierCurveTo(control1X: number, control1Y: number, control2X: number, control2Y: number, x: number, y: number) {
    const isFinite = [control1X, control1Y, control2X, control2Y, x, y].every(Number.isFinite);
    if (!isFinite) {
      return;
    }

    const control1 = this.project({
      x: control1X,
      y: control1Y
    });
    if (!this.hasSubpath) {
      this.openAt(control1);
    }

    this.continueSubpath();
    const to = this.project({
      x,
      y
    });
    this.list.push({
      kind: SegmentKind.CUBIC,
      control1,
      control2: this.project({
        x: control2X,
        y: control2Y
      }),
      to
    });
    this.current = to;
  }

  /** Adds a quadratic Bezier curve. */
  quadraticCurveTo(controlX: number, controlY: number, x: number, y: number) {
    const isFinite = [controlX, controlY, x, y].every(Number.isFinite);
    if (!isFinite) {
      return;
    }

    const control = this.project({
      x: controlX,
      y: controlY
    });
    if (!this.hasSubpath) {
      this.openAt(control);
    }

    this.continueSubpath();
    const to = this.project({
      x,
      y
    });
    this.list.push({
      kind: SegmentKind.QUADRATIC,
      control,
      to
    });
    this.current = to;
  }

  /**
   * Adds an arc of an ellipse: a line from the current point to its start, then
   * the arc. Angles are in radians from the x axis; clockwise unless told
   * otherwise.
   *
   * @throws {RangeError} when a radius is negative
   */
  ellipse(
    x: number,
    y: number,
    radiusX: number,
    radiusY: number,
    rotation: number,
    startAngle: number,
    endAngle: number,
    isCounterclockwise = false
  ) {
    const isFinite = [x, y, radiusX, radiusY, rotation, startAngle, endAngle].every(Number.isFinite);
    if (!isFinite) {
      return;
    }

    const isNegative = radiusX < 0 || radiusY < 0;
    if (isNegative) {
      throw new RangeError("The radius provided is negative");
    }

    const arc = {
      centerX: x,
      centerY: y,
      radiusX,
      radiusY,
      rotation,
      startAngle,
      sweep: sweepBetween({
        startAngle,
        endAngle,
        isCounterclockwise
      })
    };
    const isWhole = this.list.length === 0 && rotation === 0 && Math.abs(arc.sweep) === FULL_TURN;
    const first = ellipsePoint({
      arc,
      angle: startAngle
    });
    this.lineTo(first.x, first.y);
    const isFlat = radiusX === 0 || radiusY === 0;
    if (isFlat) {
      const last = ellipsePoint({
        arc,
        angle: startAngle + arc.sweep
      });
      this.lineTo(last.x, last.y);
      return;
    }

    for (const cubic of arcCubics(arc)) {
      const { control1, control2, end } = cubic;
      this.bezierCurveTo(control1.x, control1.y, control2.x, control2.y, end.x, end.y);
    }

    if (isWhole) {
      this.ellipseFirst = {
        x,
        y,
        radiusX,
        radiusY,
        projection: this.projection,
        length: this.list.length
      };
    }
  }

  /**
   * Adds a circular arc around a center.
   *
   * @throws {RangeError} when the radius is negative
   */
  arc(x: number, y: number, radius: number, startAngle: number, endAngle: number, isCounterclockwise = false) {
    this.ellipse(x, y, radius, radius, 0, startAngle, endAngle, isCounterclockwise);
  }

  /**
   * Adds an arc of a given radius that touches the line from the current point
   * to the first point and the line from there to the second.
   *
   * @throws {RangeError} when the radius is negative
   */
  arcTo(firstX: number, firstY: number, secondX: number, secondY: number, radius: number) {
    const isFinite = [firstX, firstY, secondX, secondY, radius].every(Number.isFinite);
    if (!isFinite) {
      return;
    }

    const isNegative = radius < 0;
    if (isNegative) {
      throw new RangeError("The radius provided is negative");
    }

    if (!this.hasSubpath) {
      this.moveTo(firstX, firstY);
    }

    const from = this.unproject(this.current);
    const toFirst = {
      x: from.x - firstX,
      y: from.y - firstY
    };
    const toSecond = {
      x: secondX - firstX,
      y: secondY - firstY
    };
    const firstLength = Math.hypot(toFirst.x, toFirst.y);
    const secondLength = Math.hypot(toSecond.x, toSecond.y);
    const cross = toFirst.x * toSecond.y - toFirst.y * toSecond.x;
    const isCollinear = Math.abs(cross) < COLLINEAR_TOLERANCE * firstLength * secondLength;
    const isStraight = firstLength === 0 || secondLength === 0 || radius === 0 || isCollinear;
    if (isStraight) {
      this.lineTo(firstX, firstY);
      return;
    }

    const unitFirst = {
      x: toFirst.x / firstLength,
      y: toFirst.y / firstLength
    };
    const unitSecond = {
      x: toSecond.x / secondLength,
      y: toSecond.y / secondLength
    };
    const halfAngle = Math.acos(unitFirst.x * unitSecond.x + unitFirst.y * unitSecond.y) / 2;
    const tangentLength = radius / Math.tan(halfAngle);
    const bisector = {
      x: unitFirst.x + unitSecond.x,
      y: unitFirst.y + unitSecond.y
    };
    const bisectorLength = Math.hypot(bisector.x, bisector.y);
    const centerDistance = radius / Math.sin(halfAngle);
    const centerX = firstX + bisector.x / bisectorLength * centerDistance;
    const centerY = firstY + bisector.y / bisectorLength * centerDistance;
    const tangentStart = {
      x: firstX + unitFirst.x * tangentLength,
      y: firstY + unitFirst.y * tangentLength
    };
    const tangentEnd = {
      x: firstX + unitSecond.x * tangentLength,
      y: firstY + unitSecond.y * tangentLength
    };
    this.lineTo(tangentStart.x, tangentStart.y);
    const startAngle = Math.atan2(tangentStart.y - centerY, tangentStart.x - centerX);
    const endAngle = Math.atan2(tangentEnd.y - centerY, tangentEnd.x - centerX);
    this.arc(centerX, centerY, radius, startAngle, endAngle, cross > 0);
  }

  protected addSegment({ segment, moved }: {
    segment: Segment;
    moved: (point: Vector2) => Vector2;
  }) {
    const isClose = segment.kind === SegmentKind.CLOSE;
    if (isClose) {
      this.closePath();
      return;
    }

    const to = moved(segment.to);
    const isMove = segment.kind === SegmentKind.MOVE;
    if (isMove) {
      this.moveTo(to.x, to.y);
    } else if (segment.kind === SegmentKind.LINE) {
      this.lineTo(to.x, to.y);
    } else if (segment.kind === SegmentKind.CUBIC) {
      const control1 = moved(segment.control1);
      const control2 = moved(segment.control2);
      this.bezierCurveTo(control1.x, control1.y, control2.x, control2.y, to.x, to.y);
    } else {
      const control = moved(segment.control);
      this.quadraticCurveTo(control.x, control.y, to.x, to.y);
    }
  }
}
