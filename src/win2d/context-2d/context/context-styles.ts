import type { CanvasElement } from "#src/win2d/context-2d/element/canvas-element.js";
import type { Surface } from "#src/win2d/context-2d/surface.js";
import type { DrawingState } from "#src/win2d/context-2d/state.js";
import { copyState, initialState, isFont, styleOf } from "#src/win2d/context-2d/state.js";
import { DevicePath } from "#src/win2d/context-2d/geometry/path.js";
import { CompositeOperation, ImageSmoothingQuality, LineCap, LineJoin, memberOf, TextAlign, TextBaseline, TextDirection } from "#src/win2d/context-2d/names.js";
import { colorFromCss, cssFromColor } from "#src/win2d/context-2d/paint/css-color.js";
import type { CanvasGradient, CanvasPattern } from "#src/win2d/context-2d/paint/paint.js";

/** The drawing state of a context and its settings. */
export class ContextStyles {
  /** The canvas this context draws on. */
  readonly canvas: CanvasElement;

  protected readonly surface: Surface;

  protected state: DrawingState = initialState();

  protected readonly saved: DrawingState[] = [];

  protected path = new DevicePath();

  constructor({ canvas, surface }: {
    canvas: CanvasElement;
    surface: Surface;
  }) {
    this.canvas = canvas;
    this.surface = surface;
  }

  /** Puts every setting back as in a new context (the canvas calls it when it is resized). */
  resetState() {
    this.state = initialState();
    this.saved.length = 0;
    this.path = new DevicePath();
  }

  /** Clears the canvas and puts every setting back. */
  reset() {
    const { width, height } = this.surface.target.sizeInPixels;
    this.surface.reset({
      width,
      height
    });
    this.resetState();
  }

  /** Whether the context was lost: it never is, the canvas lives as long as its device. */
  isContextLost() {
    return false;
  }

  /** The settings the context was made with. */
  getContextAttributes() {
    return {
      alpha: true,
      colorSpace: "srgb",
      desynchronized: false,
      willReadFrequently: false
    };
  }

  // State

  /** Pushes the drawing state (settings, transform and clip) on a stack. */
  save() {
    this.saved.push(copyState(this.state));
  }

  /** Pops the drawing state pushed last; does nothing when the stack is empty. */
  restore() {
    const previous = this.saved.pop();
    const hasPrevious = previous !== undefined;
    if (hasPrevious) {
      this.state = previous;
    }
  }

  /** The color, gradient or pattern shapes are filled with. */
  get fillStyle() {
    const style = this.state.fillStyle;
    return "text" in style ? style.text : style;
  }

  set fillStyle(value: string | CanvasGradient | CanvasPattern) {
    this.state.fillStyle = styleOf(value) ?? this.state.fillStyle;
  }

  /** The color, gradient or pattern outlines are drawn with. */
  get strokeStyle() {
    const style = this.state.strokeStyle;
    return "text" in style ? style.text : style;
  }

  set strokeStyle(value: string | CanvasGradient | CanvasPattern) {
    this.state.strokeStyle = styleOf(value) ?? this.state.strokeStyle;
  }

  /** The width of lines, in pixels; a value that is not positive is ignored. */
  get lineWidth() {
    return this.state.lineWidth;
  }

  set lineWidth(value: number) {
    const isValid = Number.isFinite(value) && value > 0;
    if (isValid) {
      this.state.lineWidth = value;
    }
  }

  /** The end of lines: `butt`, `round` or `square`. */
  get lineCap() {
    return this.state.lineCap;
  }

  set lineCap(value: LineCap) {
    this.state.lineCap = memberOf({
      set: LineCap,
      value
    }) ?? this.state.lineCap;
  }

  /** The corners of lines: `miter`, `round` or `bevel`. */
  get lineJoin() {
    return this.state.lineJoin;
  }

  set lineJoin(value: LineJoin) {
    this.state.lineJoin = memberOf({
      set: LineJoin,
      value
    }) ?? this.state.lineJoin;
  }

  /** How long a miter may be, in line widths; a value that is not positive is ignored. */
  get miterLimit() {
    return this.state.miterLimit;
  }

  set miterLimit(value: number) {
    const isValid = Number.isFinite(value) && value > 0;
    if (isValid) {
      this.state.miterLimit = value;
    }
  }

  /** Sets the dash pattern: lengths of dashes and gaps in pixels; an odd count is repeated, a bad list ignored. */
  setLineDash(segments: number[]) {
    const isValid = Array.isArray(segments) && segments.every(length => Number.isFinite(length) && length >= 0);
    if (!isValid) {
      return;
    }

    const isOdd = segments.length % 2 === 1;
    this.state.lineDash = isOdd ? [...segments, ...segments] : [...segments];
  }

  /** The dash pattern. */
  getLineDash() {
    return [...this.state.lineDash];
  }

  /** Where in the dash pattern a line starts, in pixels. */
  get lineDashOffset() {
    return this.state.lineDashOffset;
  }

  set lineDashOffset(value: number) {
    if (Number.isFinite(value)) {
      this.state.lineDashOffset = value;
    }
  }

  /** How opaque everything drawn is, from 0 to 1. */
  get globalAlpha() {
    return this.state.globalAlpha;
  }

  set globalAlpha(value: number) {
    const isValid = value >= 0 && value <= 1;
    if (isValid) {
      this.state.globalAlpha = value;
    }
  }

  /** How a shape combines with what is already drawn; the names the documentation lists, others are ignored. */
  get globalCompositeOperation() {
    return this.state.composite;
  }

  set globalCompositeOperation(value: string) {
    this.state.composite = memberOf({
      set: CompositeOperation,
      value
    }) ?? this.state.composite;
  }

  /** Whether images are smoothed when scaled. */
  get imageSmoothingEnabled() {
    return this.state.isSmoothing;
  }

  set imageSmoothingEnabled(isEnabled: boolean) {
    this.state.isSmoothing = Boolean(isEnabled);
  }

  /** How well images are smoothed: `low`, `medium` or `high`. */
  get imageSmoothingQuality() {
    return this.state.smoothingQuality;
  }

  set imageSmoothingQuality(value: ImageSmoothingQuality) {
    this.state.smoothingQuality = memberOf({
      set: ImageSmoothingQuality,
      value
    }) ?? this.state.smoothingQuality;
  }

  /** The color of shadows. */
  get shadowColor() {
    return this.state.shadowColorText;
  }

  set shadowColor(value: string) {
    const color = colorFromCss(value);
    const isColor = color !== undefined;
    if (isColor) {
      this.state.shadowColor = color;
      this.state.shadowColorText = cssFromColor(color);
    }
  }

  /** How soft shadows are, in pixels. */
  get shadowBlur() {
    return this.state.shadowBlur;
  }

  set shadowBlur(value: number) {
    const isValid = Number.isFinite(value) && value >= 0;
    if (isValid) {
      this.state.shadowBlur = value;
    }
  }

  /** How far shadows are moved right, in pixels. */
  get shadowOffsetX() {
    return this.state.shadowOffsetX;
  }

  set shadowOffsetX(value: number) {
    if (Number.isFinite(value)) {
      this.state.shadowOffsetX = value;
    }
  }

  /** How far shadows are moved down, in pixels. */
  get shadowOffsetY() {
    return this.state.shadowOffsetY;
  }

  set shadowOffsetY(value: number) {
    if (Number.isFinite(value)) {
      this.state.shadowOffsetY = value;
    }
  }

  /** The CSS font shorthand text is drawn in; a value that is not a font is ignored. */
  get font() {
    return this.state.font;
  }

  set font(value: string) {
    if (isFont(value)) {
      this.state.font = value.trim();
    }
  }

  /** Where text sits horizontally around its point. */
  get textAlign() {
    return this.state.textAlign;
  }

  set textAlign(value: TextAlign) {
    this.state.textAlign = memberOf({
      set: TextAlign,
      value
    }) ?? this.state.textAlign;
  }

  /** Where text sits vertically around its point. */
  get textBaseline() {
    return this.state.textBaseline;
  }

  set textBaseline(value: TextBaseline) {
    this.state.textBaseline = memberOf({
      set: TextBaseline,
      value
    }) ?? this.state.textBaseline;
  }

  /** The direction text reads, which `start` and `end` alignment follow. */
  get direction() {
    return this.state.direction;
  }

  set direction(value: TextDirection) {
    this.state.direction = memberOf({
      set: TextDirection,
      value
    }) ?? this.state.direction;
  }

  /** Always `none`: filters are not supported. */
  get filter() {
    return "none";
  }
}
