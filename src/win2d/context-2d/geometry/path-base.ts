import type { Segment, WholeEllipse } from "./path-segments.ts";
import type { Vector2 } from "#winui/microsoft/graphics/canvas/CanvasDrawingSession";
import { SegmentKind } from "./path-segments.ts";
import { IDENTITY } from "#src/win2d/geometry/matrix.js";

/** The segments of a path and its straight lines. */
export class PathBase {
  protected readonly list: Segment[] = [];

  protected current: Vector2 = {
    x: 0,
    y: 0
  };

  protected start: Vector2 = {
    x: 0,
    y: 0
  };

  protected hasSubpath = false;

  protected isOpen = false;

  protected ellipseFirst: WholeEllipse | undefined = undefined;

  /** The steps of the path so far. */
  get segments() {
    return this.list;
  }

  /** The ellipse that is all the path draws, if it draws one and nothing else. */
  get wholeEllipse() {
    const ellipse = this.ellipseFirst;
    const hasMore = ellipse !== undefined && this.list.slice(ellipse.length).some(segment => segment.kind !== SegmentKind.CLOSE);
    return hasMore ? undefined : ellipse;
  }

  /** The matrix `project` moves points by. */
  protected get projection() {
    return IDENTITY;
  }

  /** Where a point of the path's own coordinates is kept in the steps. */
  protected project(point: Vector2) {
    return point;
  }

  /** The inverse of `project`. */
  protected unproject(point: Vector2) {
    return point;
  }

  protected openAt(point: Vector2) {
    this.list.push({
      kind: SegmentKind.MOVE,
      to: point
    });
    this.start = point;
    this.current = point;
    this.hasSubpath = true;
    this.isOpen = true;
  }

  protected continueSubpath() {
    if (!this.isOpen) {
      this.openAt(this.start);
    }
  }

  /** Starts a new subpath at a point. */
  moveTo(x: number, y: number) {
    const isInvalid = !Number.isFinite(x) || !Number.isFinite(y);
    if (isInvalid) {
      return;
    }

    this.openAt(
      this.project({
        x,
        y
      })
    );
  }

  /** Adds a straight line to a point. */
  lineTo(x: number, y: number) {
    const isInvalid = !Number.isFinite(x) || !Number.isFinite(y);
    if (isInvalid) {
      return;
    }

    const to = this.project({
      x,
      y
    });
    if (!this.hasSubpath) {
      this.openAt(to);
      return;
    }

    this.continueSubpath();
    this.list.push({
      kind: SegmentKind.LINE,
      to
    });
    this.current = to;
  }

  /** Closes the subpath with a line back to its start. */
  closePath() {
    if (!this.isOpen) {
      return;
    }

    this.list.push({ kind: SegmentKind.CLOSE });
    this.current = this.start;
    this.isOpen = false;
  }
}
