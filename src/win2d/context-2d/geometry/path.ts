import { PathCurves } from "#src/win2d/context-2d/geometry/path-curves.js";
import type { CornerRadius, MatrixInit } from "./path-segments.ts";
import type { Matrix3x2, Vector2 } from "#winui/microsoft/graphics/canvas/CanvasDrawingSession";
import { appendSvgPath } from "./svg-path.ts";
import { cornersOf, fittedCorners, HALF_TURN, matrixFromInit, QUARTER_TURN } from "./path-segments.ts";
import { IDENTITY } from "#src/win2d/geometry/matrix.js";
import { applyToPoint, invert } from "./transform-math.ts";

export { type CornerRadius, matrixFromInit, type MatrixInit, type Segment, SegmentKind, type WholeEllipse } from "./path-segments.ts";
/**
 * A path, as the platform's Path2D: build it with the same calls as a canvas
 * context, then fill, stroke or clip with it. Pass an SVG path string (the `d`
 * of a `<path>`) or another Path2D to start from.
 */
export class Path2D extends PathCurves {
  constructor(source?: Path2D | string) {
    super();
    const isPath = source instanceof Path2D;
    if (isPath) {
      this.addPath(source);
      return;
    }

    const isSvg = typeof source === "string";
    if (isSvg) {
      appendSvgPath({
        path: this,
        data: source
      });
    }
  }

  /** Adds a closed rectangle. */
  rect(x: number, y: number, width: number, height: number) {
    const isFinite = [x, y, width, height].every(Number.isFinite);
    if (!isFinite) {
      return;
    }

    this.moveTo(x, y);
    this.lineTo(x + width, y);
    this.lineTo(x + width, y + height);
    this.lineTo(x, y + height);
    this.closePath();
  }

  /**
   * Adds a closed rectangle with rounded corners. The radii follow
   * `border-radius`: one to four numbers or `{ x, y }` pairs, top left first.
   *
   * @throws {RangeError} when a radius is negative
   */
  roundRect(x: number, y: number, width: number, height: number, radii: CornerRadius | CornerRadius[] = 0) {
    const isFinite = [x, y, width, height].every(Number.isFinite);
    if (!isFinite) {
      return;
    }

    const corners = cornersOf(radii);
    const isNegative = corners.some(corner => corner.x < 0 || corner.y < 0);
    if (isNegative) {
      throw new RangeError("A radius provided is negative");
    }

    const left = Math.min(x, x + width);
    const top = Math.min(y, y + height);
    const wide = Math.abs(width);
    const high = Math.abs(height);
    const [topLeft, topRight, bottomRight, bottomLeft] = fittedCorners({
      corners,
      width: wide,
      height: high
    });
    const hasCorners = topLeft && topRight && bottomRight && bottomLeft;
    if (!hasCorners) {
      return;
    }

    this.moveTo(left + topLeft.x, top);
    this.lineTo(left + wide - topRight.x, top);
    this.ellipse(left + wide - topRight.x, top + topRight.y, topRight.x, topRight.y, 0, -QUARTER_TURN, 0);
    this.lineTo(left + wide, top + high - bottomRight.y);
    const bottomRightX = left + wide - bottomRight.x;
    const bottomRightY = top + high - bottomRight.y;
    this.ellipse(bottomRightX, bottomRightY, bottomRight.x, bottomRight.y, 0, 0, QUARTER_TURN);
    this.lineTo(left + bottomLeft.x, top + high);
    const bottomLeftY = top + high - bottomLeft.y;
    this.ellipse(left + bottomLeft.x, bottomLeftY, bottomLeft.x, bottomLeft.y, 0, QUARTER_TURN, HALF_TURN);
    this.lineTo(left, top + topLeft.y);
    this.ellipse(left + topLeft.x, top + topLeft.y, topLeft.x, topLeft.y, 0, HALF_TURN, HALF_TURN + QUARTER_TURN);
    this.closePath();
  }

  /** Adds the steps of another path, moved by a matrix. */
  addPath(path: Path2D, transform: MatrixInit = {}) {
    const matrix = matrixFromInit(transform);
    function moved(point: Vector2) {
      return applyToPoint({
        matrix,
        ...point
      });
    }

    for (const segment of path.segments) {
      this.addSegment({
        segment,
        moved
      });
    }
  }
}

/**
 * The path of a canvas context: what it adds is moved by the transform in force
 * when it is added, so its steps are in device coordinates.
 */
export class DevicePath extends Path2D {
  matrix: Matrix3x2 = IDENTITY;

  protected override get projection() {
    return this.matrix;
  }

  protected override project(point: Vector2) {
    return applyToPoint({
      matrix: this.matrix,
      ...point
    });
  }

  protected override unproject(point: Vector2) {
    return applyToPoint({
      matrix: invert(this.matrix),
      ...point
    });
  }
}
