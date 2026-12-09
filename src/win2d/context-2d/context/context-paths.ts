import { GradientSpecKind } from "#src/css/parse/gradient/shared.js";
import { DevicePath, matrixFromInit } from "#src/win2d/context-2d/geometry/path.js";
import { CanvasGradient, CanvasPattern, repetitionOf } from "#src/win2d/context-2d/paint/paint.js";
import type { FillRule } from "#src/win2d/context-2d/names.js";
import type { Matrix3x2 } from "#winui/microsoft/graphics/canvas/CanvasDrawingSession";
import { IDENTITY, multiply, rotation, scaling, translation } from "#src/win2d/geometry/matrix.js";
import { bitmapOf, isFiniteList } from "#src/win2d/context-2d/context/context-values.js";
import { invert, isFiniteMatrix, isIdentityMatrix, isInvertible } from "#src/win2d/context-2d/geometry/transform-math.js";
import type { MatrixInit , Path2D } from "#src/win2d/context-2d/geometry/path.js";
import type { ImageSource, TransformMatrix } from "#src/win2d/context-2d/context/context-values.js";
import { buildGeometry, ellipseGeometry } from "#src/win2d/context-2d/geometry/geometry.js";
import { ContextStyles } from "#src/win2d/context-2d/context/context-styles.js";

/** The transform, the gradients and patterns, and the current path. */
export class ContextPaths extends ContextStyles {
  // Transforms

  protected transformBy(matrix: Matrix3x2) {
    this.state.matrix = multiply({
      first: matrix,
      second: this.state.matrix
    });
  }

  /** Scales what is drawn after it. */
  scale(x: number, y: number) {
    if (isFiniteList([x, y])) {
      this.transformBy(
        scaling({
          x,
          y
        })
      );
    }
  }

  /** Turns what is drawn after it, by an angle in radians. */
  rotate(angle: number) {
    if (Number.isFinite(angle)) {
      this.transformBy(rotation({ radians: angle }));
    }
  }

  /** Moves what is drawn after it. */
  translate(x: number, y: number) {
    if (isFiniteList([x, y])) {
      this.transformBy(
        translation({
          x,
          y
        })
      );
    }
  }

  /** Multiplies the transform by a matrix (a, b, c, d are the linear part, e and f the move). */
  transform(scaleX: number, skewY: number, skewX: number, scaleY: number, moveX: number, moveY: number) {
    const matrix = matrixFromInit({
      a: scaleX,
      b: skewY,
      c: skewX,
      d: scaleY,
      e: moveX,
      f: moveY
    });
    if (isFiniteMatrix(matrix)) {
      this.transformBy(matrix);
    }
  }

  /** Replaces the transform with six numbers, or a matrix object with a to f; no argument resets it. */
  setTransform(
    scaleXOrMatrix?: number | MatrixInit,
    skewY?: number,
    skewX?: number,
    scaleY?: number,
    moveX?: number,
    moveY?: number
  ) {
    const isNumbers = typeof scaleXOrMatrix === "number";
    const matrix = matrixFromInit(
      isNumbers ? {
        a: scaleXOrMatrix,
        b: skewY,
        c: skewX,
        d: scaleY,
        e: moveX,
        f: moveY
      } : scaleXOrMatrix ?? {}
    );
    if (isFiniteMatrix(matrix)) {
      this.state.matrix = matrix;
    }
  }

  /** Puts the transform back to the identity. */
  resetTransform() {
    this.state.matrix = IDENTITY;
  }

  /** The transform, as a matrix with a to f. */
  getTransform() {
    const matrix = this.state.matrix;
    return {
      a: matrix.m11,
      b: matrix.m12,
      c: matrix.m21,
      d: matrix.m22,
      e: matrix.m31,
      f: matrix.m32,
      m11: matrix.m11,
      m12: matrix.m12,
      m21: matrix.m21,
      m22: matrix.m22,
      m41: matrix.m31,
      m42: matrix.m32,
      is2D: true,
      isIdentity: isIdentityMatrix(matrix)
    } satisfies TransformMatrix;
  }

  // Gradients and patterns

  /** A gradient along a line; add its colors with `addColorStop`. */
  createLinearGradient(startX: number, startY: number, endX: number, endY: number) {
    return new CanvasGradient({
      kind: GradientSpecKind.LINEAR,
      startX,
      startY,
      endX,
      endY
    });
  }

  /**
   * A gradient between two circles; add its colors with `addColorStop`. Win2D has
   * one circle and an origin, so a start radius is exact only when both circles
   * share their center.
   */
  createRadialGradient(
    startX: number,
    startY: number,
    startRadius: number,
    endX: number,
    endY: number,
    endRadius: number
  ) {
    return new CanvasGradient({
      kind: GradientSpecKind.RADIAL,
      startX,
      startY,
      startRadius,
      endX,
      endY,
      endRadius
    });
  }

  /**
   * A gradient around a point, clockwise from an angle in radians (0 points
   * right); add its colors with `addColorStop`.
   *
   * @throws {TypeError} when a number is not finite
   */
  createConicGradient(startAngle: number, centerX: number, centerY: number) {
    const isFinitePlace = isFiniteList([startAngle, centerX, centerY]);
    if (!isFinitePlace) {
      throw new TypeError("The conic gradient's angle and center must be finite");
    }

    return new CanvasGradient({
      kind: GradientSpecKind.CONIC,
      startAngle,
      centerX,
      centerY
    });
  }

  /** A pattern that repeats an image: `repeat`, `repeat-x`, `repeat-y` or `no-repeat`. */
  createPattern(image: ImageSource, repetition: string | null) {
    const kind = repetitionOf(repetition);
    const isUnknown = kind === undefined;
    if (isUnknown) {
      throw new SyntaxError(`"${repetition}" is not a repetition`);
    }

    return new CanvasPattern(bitmapOf(image), kind);
  }

  // Paths

  protected get devicePath() {
    this.path.matrix = this.state.matrix;
    return this.path;
  }

  /** Starts a new path, forgetting the current one. */
  beginPath() {
    this.path = new DevicePath();
  }

  /** Closes the current subpath with a line to its start. */
  closePath() {
    this.devicePath.closePath();
  }

  /** Starts a new subpath at a point. */
  moveTo(x: number, y: number) {
    this.devicePath.moveTo(x, y);
  }

  /** Adds a line to a point. */
  lineTo(x: number, y: number) {
    this.devicePath.lineTo(x, y);
  }

  /** Adds a cubic Bezier curve. */
  bezierCurveTo(control1X: number, control1Y: number, control2X: number, control2Y: number, x: number, y: number) {
    this.devicePath.bezierCurveTo(control1X, control1Y, control2X, control2Y, x, y);
  }

  /** Adds a quadratic Bezier curve. */
  quadraticCurveTo(controlX: number, controlY: number, x: number, y: number) {
    this.devicePath.quadraticCurveTo(controlX, controlY, x, y);
  }

  /**
   * Adds a circular arc.
   *
   * @throws {RangeError} when the radius is negative
   */
  arc(x: number, y: number, radius: number, startAngle: number, endAngle: number, isCounterclockwise = false) {
    this.devicePath.arc(x, y, radius, startAngle, endAngle, isCounterclockwise);
  }

  /**
   * Adds an arc of a given radius that touches two lines.
   *
   * @throws {RangeError} when the radius is negative
   */
  arcTo(firstX: number, firstY: number, secondX: number, secondY: number, radius: number) {
    this.devicePath.arcTo(firstX, firstY, secondX, secondY, radius);
  }

  /**
   * Adds an arc of an ellipse.
   *
   * @throws {RangeError} when a radius is negative
   */
  ellipse(
    x: number,
    y: number,
    radiusX: number,
    radiusY: number,
    rotationAngle: number,
    startAngle: number,
    endAngle: number,
    isCounterclockwise = false
  ) {
    this.devicePath.ellipse(x, y, radiusX, radiusY, rotationAngle, startAngle, endAngle, isCounterclockwise);
  }

  /** Adds a closed rectangle. */
  rect(x: number, y: number, width: number, height: number) {
    this.devicePath.rect(x, y, width, height);
  }

  /**
   * Adds a closed rectangle with rounded corners (one to four radii, as in `border-radius`).
   *
   * @throws {RangeError} when a radius is negative
   */
  roundRect(x: number, y: number, width: number, height: number, radii?: number | {
    x?: number;
    y?: number;
  } | (number | {
    x?: number;
    y?: number;
  })[]) {
    this.devicePath.roundRect(x, y, width, height, radii);
  }

  // The geometry of what is filled, stroked, clipped or hit-tested

  // User-space geometry of a Path2D, or of the current path (kept in device
  // space, so moved back by the inverse transform); undefined if there is none.
  protected userGeometry({ path, rule }: {
    path: Path2D | undefined;
    rule: FillRule;
  }) {
    const isCurrent = path === undefined;
    const matrix = this.state.matrix;
    const isSingular = isCurrent && !isInvertible(matrix);
    if (isSingular) {
      return undefined;
    }

    return buildGeometry({
      creator: this.surface.device,
      segments: (path ?? this.path).segments,
      matrix: isCurrent ? invert(matrix) : IDENTITY,
      rule
    });
  }

  // What fill() fills. A stroke keeps the traced path: its dashes start where the arc did.
  protected filledGeometry({ path, rule }: {
    path: Path2D | undefined;
    rule: FillRule;
  }) {
    const ellipse = (path ?? this.path).wholeEllipse;
    const isCurrent = path === undefined;
    const matrix = this.state.matrix;
    const isTraced = ellipse === undefined || (isCurrent && !isInvertible(matrix));
    if (isTraced) {
      return this.userGeometry({
        path,
        rule
      });
    }

    return ellipseGeometry({
      creator: this.surface.device,
      ellipse,
      matrix: isCurrent ? invert(matrix) : IDENTITY
    });
  }

  // Device-space geometry, for the clip and for point tests.
  protected deviceGeometry({ path, rule }: {
    path: Path2D | undefined;
    rule: FillRule;
  }) {
    return buildGeometry({
      creator: this.surface.device,
      segments: (path ?? this.path).segments,
      matrix: path === undefined ? IDENTITY : this.state.matrix,
      rule
    });
  }
}
