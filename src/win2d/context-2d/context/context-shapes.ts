import { Path2D } from "#src/win2d/context-2d/geometry/path.js";
import { CompositeOperation, FillRule, fillRuleOf } from "#src/win2d/context-2d/names.js";
import type { CanvasDrawingSession } from "#winui/microsoft/graphics/canvas/CanvasDrawingSession";
import { IDENTITY, multiply, scaling } from "#src/win2d/geometry/matrix.js";
import { isFiniteList, OPAQUE_BLACK } from "#src/win2d/context-2d/context/context-values.js";
import { applyToPoint, invert, isInvertible } from "#src/win2d/context-2d/geometry/transform-math.js";
import type { TextMetrics } from "#src/win2d/context-2d/context/context-values.js";
import type { Paint } from "#src/win2d/canvas/draw.js";
import { drawLayout, fillBox, strokeWith } from "#src/win2d/context-2d/paint/paint-calls.js";
import { CanvasGeometry } from "#winui/microsoft/graphics/canvas/geometry/CanvasGeometry";
import { createStrokeStyle } from "#src/win2d/context-2d/paint/stroke-style.js";
import { CanvasGeometryCombine } from "#winui/microsoft/graphics/canvas/geometry/CanvasGeometryCombine";
import type { Rectangle } from "#src/win2d/context-2d/content/image-plan.js";
import { parseFont } from "#src/win2d/context-2d/content/font.js";
import { placeText } from "#src/win2d/context-2d/content/text-layout.js";
import { ContextCompositing } from "#src/win2d/context-2d/context/context-compositing.js";

/** Filling, stroking and hit testing paths, rectangles and text. */
export class ContextShapes extends ContextCompositing {
  /** Fills the current path (or a Path2D) with `fillStyle`; the rule is `nonzero` or `evenodd`. */
  fill(pathOrRule?: Path2D | FillRule, rule?: FillRule) {
    const path = pathOrRule instanceof Path2D ? pathOrRule : undefined;
    const geometry = this.filledGeometry({
      path,
      rule: fillRuleOf(path === undefined ? pathOrRule : rule)
    });
    const isDrawable = geometry !== undefined;
    if (isDrawable) {
      this.fillGeometryWith({
        geometry,
        style: this.state.fillStyle
      });
    }
  }

  /** Draws the outline of the current path (or a Path2D) with `strokeStyle`. */
  stroke(path?: Path2D) {
    const geometry = this.userGeometry({
      path,
      rule: FillRule.NONZERO
    });
    const isDrawable = geometry !== undefined;
    if (isDrawable) {
      this.strokeGeometryWith({
        geometry,
        style: this.state.strokeStyle
      });
    }
  }

  /** Limits later drawing to inside the current path (or a Path2D); only restore() lifts it. */
  clip(pathOrRule?: Path2D | FillRule, rule?: FillRule) {
    const path = pathOrRule instanceof Path2D ? pathOrRule : undefined;
    const region = this.deviceGeometry({
      path,
      rule: fillRuleOf(path === undefined ? pathOrRule : rule)
    });
    const { clip } = this.state;
    this.state.clip = clip === undefined ? region : clip.combineWith(region, IDENTITY, CanvasGeometryCombine.Intersect);

    const hasClip = clip !== undefined;
    if (hasClip) {
      region.close();
    }
  }

  /** Whether a point (in canvas pixels, whatever the transform) is inside the current path or a Path2D. */
  isPointInPath(pathOrX: Path2D | number, xOrY: number, yOrRule?: number | FillRule, rule?: FillRule) {
    const isPath = pathOrX instanceof Path2D;
    const point = isPath ? {
      x: xOrY,
      y: Number(yOrRule)
    } : {
      x: pathOrX,
      y: xOrY
    };
    const geometry = this.deviceGeometry({
      path: isPath ? pathOrX : undefined,
      rule: fillRuleOf(isPath ? rule : yOrRule)
    });
    const isInside = isFiniteList([point.x, point.y]) && geometry.fillContainsPoint(point);
    geometry.close();
    return isInside;
  }

  /**
   * Whether a point (in canvas pixels, whatever the transform) is on the outline
   * of the current path or a Path2D, as `stroke` would draw it.
   */
  isPointInStroke(pathOrX: Path2D | number, xOrY: number, y?: number) {
    const isPath = pathOrX instanceof Path2D;
    const device = isPath ? {
      x: xOrY,
      y: Number(y)
    } : {
      x: pathOrX,
      y: xOrY
    };
    const geometry = this.userGeometry({
      path: isPath ? pathOrX : undefined,
      rule: FillRule.NONZERO
    });
    const isReadable = geometry !== undefined && isFiniteList([device.x, device.y]) && isInvertible(this.state.matrix);
    if (!isReadable) {
      return false;
    }

    const strokeStyle = createStrokeStyle(this.state);
    const isOnStroke = geometry.strokeContainsPointWithStrokeStyle(
      applyToPoint({
        matrix: invert(this.state.matrix),
        ...device
      }), this.state.lineWidth, strokeStyle
    );
    strokeStyle.close();
    geometry.close();
    return isOnStroke;
  }

  // Rectangles

  // A rectangle with a positive size, or undefined when there is nothing to draw.
  protected drawableBox({ x, y, width, height }: Rectangle) {
    const isDrawable = isFiniteList([x, y, width, height]) && width !== 0 && height !== 0;
    return isDrawable ? {
      x: Math.min(x, x + width),
      y: Math.min(y, y + height),
      width: Math.abs(width),
      height: Math.abs(height)
    } : undefined;
  }

  // Fills a rectangle with the fill style, or clears it (opaque, whatever the alpha, shadow and operation).
  protected paintRectangle({ rectangle, isClearing }: {
    rectangle: Rectangle;
    isClearing: boolean;
  }) {
    const box = this.drawableBox(rectangle);
    const isNothing = box === undefined;
    if (isNothing) {
      return;
    }

    const matrix = this.state.matrix;
    this.emit({
      composite: isClearing ? CompositeOperation.DESTINATION_OUT : this.state.composite,
      isShadowed: !isClearing && this.hasShadow,
      render: session => {
        session.transform = matrix;

        if (isClearing) {
          fillBox({
            session,
            ...box,
            paint: OPAQUE_BLACK
          });
          return;
        }

        this.withPaint({
          session,
          style: this.state.fillStyle,
          draw: paint => fillBox({
            session,
            ...box,
            paint
          })
        });
      }
    });
  }

  /** Fills a rectangle with `fillStyle`. */
  fillRect(x: number, y: number, width: number, height: number) {
    this.paintRectangle({
      rectangle: {
        x,
        y,
        width,
        height
      },
      isClearing: false
    });
  }

  /** Draws the outline of a rectangle with `strokeStyle`. */
  strokeRect(x: number, y: number, width: number, height: number) {
    const isDrawable = isFiniteList([x, y, width, height]) && (width !== 0 || height !== 0);
    if (!isDrawable) {
      return;
    }

    this.strokeGeometryWith({
      geometry: CanvasGeometry.createRectangle(this.surface.device, x, y, width, height),
      style: this.state.strokeStyle
    });
  }

  /** Makes a rectangle transparent, inside the clip. */
  clearRect(x: number, y: number, width: number, height: number) {
    this.paintRectangle({
      rectangle: {
        x,
        y,
        width,
        height
      },
      isClearing: true
    });
  }

  // Text

  protected drawText({ text, x, y, maxWidth, isStroke }: {
    text: string;
    x: number;
    y: number;
    maxWidth: number | undefined;
    isStroke: boolean;
  }) {
    const font = parseFont(this.state.font);
    const hasLimit = maxWidth !== undefined;
    const isDrawable = font !== undefined && isFiniteList([x, y]) && (!hasLimit || maxWidth > 0);
    if (!isDrawable) {
      return;
    }

    const placed = placeText({
      creator: this.surface.device,
      text,
      font,
      align: this.state.textAlign,
      baseline: this.state.textBaseline,
      direction: this.state.direction
    });
    const isTooWide = hasLimit && placed.width > maxWidth;
    const matrix = multiply({
      first: scaling({
        x: isTooWide ? maxWidth / placed.width : 1,
        y: 1,
        centerX: x,
        centerY: y
      }),
      second: this.state.matrix
    });
    const style = isStroke ? this.state.strokeStyle : this.state.fillStyle;
    const strokeStyle = createStrokeStyle(this.state);
    this.emit({
      render: session => {
        session.transform = matrix;
        this.withPaint({
          session,
          style,
          draw: paint => this.drawLaidOutText({
            session,
            placed,
            paint,
            origin: {
              x,
              y
            },
            stroke: isStroke ? strokeStyle : undefined
          })
        });
      }
    });
    strokeStyle.close();
    placed.layout.close();
  }

  protected drawLaidOutText({ session, placed, paint, origin, stroke }: {
    session: CanvasDrawingSession;
    placed: ReturnType<typeof placeText>;
    paint: Paint;
    origin: {
      x: number;
      y: number;
    };
    stroke: ReturnType<typeof createStrokeStyle> | undefined;
  }) {
    const left = origin.x + placed.left;
    const top = origin.y + placed.top;
    const isFilled = stroke === undefined;
    if (isFilled) {
      drawLayout({
        session,
        layout: placed.layout,
        x: left,
        y: top,
        paint
      });
      return;
    }

    const outline = CanvasGeometry.createText(placed.layout);
    strokeWith({
      session,
      geometry: outline,
      paint,
      width: this.state.lineWidth,
      style: stroke,
      x: left,
      y: top
    });
    outline.close();
  }

  /** Draws text with `fillStyle`; wider than `maxWidth`, it is squeezed to fit. */
  fillText(text: string, x: number, y: number, maxWidth?: number) {
    this.drawText({
      text,
      x,
      y,
      maxWidth,
      isStroke: false
    });
  }

  /** Draws the outline of text with `strokeStyle`. */
  strokeText(text: string, x: number, y: number, maxWidth?: number) {
    this.drawText({
      text,
      x,
      y,
      maxWidth,
      isStroke: true
    });
  }

  /** Measures text in the current font: `width` is its advance, the bounding boxes are around its ink. */
  measureText(text: string) {
    const font = parseFont(this.state.font);
    const isUnreadable = font === undefined;
    if (isUnreadable) {
      return this.emptyMetrics();
    }

    const placed = placeText({
      creator: this.surface.device,
      text,
      font,
      align: this.state.textAlign,
      baseline: this.state.textBaseline,
      direction: this.state.direction
    });
    const ink = placed.layout.drawBounds;
    placed.layout.close();
    return {
      width: placed.width,
      actualBoundingBoxLeft: -(placed.left + ink.x),
      actualBoundingBoxRight: placed.left + ink.x + ink.width,
      actualBoundingBoxAscent: -(placed.top + ink.y),
      actualBoundingBoxDescent: placed.top + ink.y + ink.height,
      fontBoundingBoxAscent: -placed.top,
      fontBoundingBoxDescent: placed.top + placed.height,
      emHeightAscent: placed.ascent,
      emHeightDescent: placed.height - placed.ascent
    } satisfies TextMetrics;
  }

  protected emptyMetrics() {
    return {
      width: 0,
      actualBoundingBoxLeft: 0,
      actualBoundingBoxRight: 0,
      actualBoundingBoxAscent: 0,
      actualBoundingBoxDescent: 0,
      fontBoundingBoxAscent: 0,
      fontBoundingBoxDescent: 0,
      emHeightAscent: 0,
      emHeightDescent: 0
    } satisfies TextMetrics;
  }
}
