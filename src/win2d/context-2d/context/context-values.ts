import { CompositeOperation, ImageSmoothingQuality } from "#src/win2d/context-2d/names.js";
import { CanvasComposite } from "#winui/microsoft/graphics/canvas/CanvasComposite";
import { CanvasImageInterpolation } from "#winui/microsoft/graphics/canvas/CanvasImageInterpolation";
import { CanvasBitmap } from "#winui/microsoft/graphics/canvas/CanvasBitmap";

export const COMPOSITES = new Map<CompositeOperation, CanvasComposite>([
  [CompositeOperation.SOURCE_OVER, CanvasComposite.SourceOver],
  [CompositeOperation.SOURCE_IN, CanvasComposite.SourceIn],
  [CompositeOperation.SOURCE_OUT, CanvasComposite.SourceOut],
  [CompositeOperation.SOURCE_ATOP, CanvasComposite.SourceAtop],
  [CompositeOperation.DESTINATION_OVER, CanvasComposite.DestinationOver],
  [CompositeOperation.DESTINATION_IN, CanvasComposite.DestinationIn],
  [CompositeOperation.DESTINATION_OUT, CanvasComposite.DestinationOut],
  [CompositeOperation.DESTINATION_ATOP, CanvasComposite.DestinationAtop],
  [CompositeOperation.LIGHTER, CanvasComposite.Add],
  [CompositeOperation.COPY, CanvasComposite.Copy],
  [CompositeOperation.XOR, CanvasComposite.Xor]
]);

export const SMOOTHING = new Map<ImageSmoothingQuality, CanvasImageInterpolation>([
  [ImageSmoothingQuality.LOW, CanvasImageInterpolation.Linear],
  [ImageSmoothingQuality.MEDIUM, CanvasImageInterpolation.Cubic],
  [ImageSmoothingQuality.HIGH, CanvasImageInterpolation.HighQualityCubic]
]);

export const SHADOW_BLUR_TO_DEVIATION = 2;

export const OPAQUE_BLACK = {
  a: 255,
  r: 0,
  g: 0,
  b: 0
};

/** What drawImage and createPattern take: a bitmap, or a canvas (anything with a `target` bitmap). */
export type ImageSource = CanvasBitmap | { readonly target: CanvasBitmap };

/** The matrix getTransform returns: a DOMMatrix's members for a 2D transform. */
export interface TransformMatrix {
  a: number;
  b: number;
  c: number;
  d: number;
  e: number;
  f: number;
  m11: number;
  m12: number;
  m21: number;
  m22: number;
  m41: number;
  m42: number;
  is2D: true;
  isIdentity: boolean;
}

/** What measureText returns, from the layout Win2D makes: widths and bounds in pixels. */
export interface TextMetrics {
  width: number;
  actualBoundingBoxLeft: number;
  actualBoundingBoxRight: number;
  actualBoundingBoxAscent: number;
  actualBoundingBoxDescent: number;
  fontBoundingBoxAscent: number;
  fontBoundingBoxDescent: number;
  emHeightAscent: number;
  emHeightDescent: number;
}

/** The bitmap of an image source. */
export function bitmapOf(source: ImageSource) {
  return source instanceof CanvasBitmap ? source : source.target;
}

/** Whether every number is finite. */
export function isFiniteList(values: number[]) {
  return values.every(Number.isFinite);
}
