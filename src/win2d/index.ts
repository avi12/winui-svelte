// The opt-in Win2D part of the package: `winui-svelte/win2d`. Nothing of it is
// loaded by an app that does not import it, and the native library
// (Microsoft.Graphics.Canvas.dll) is only activated by the first Win2D class
// the app uses.

export * from "#src/components/generated/win2d/index.js";
export { default as Canvas } from "./canvas/Canvas.svelte";
export type { CanvasFrame, CanvasProps } from "./canvas/canvas-props.ts";
export * from "./classes.ts";
export { applyEffect, BACKDROP, createEffectBrush, effectSource, ELEMENT_SOURCE } from "./effects/composition.ts";
export { elementVisualOf } from "./element/element-visual.ts";
export type { ElementVisual } from "./element/element-visual.ts";
export type { Paint, TextOptions } from "./canvas/draw.ts";
export {
  clear,
  drawBitmap,
  drawCircle,
  drawEllipse,
  drawGeometry,
  drawImage,
  drawLine,
  drawRectangle,
  drawText,
  fillCircle,
  fillEllipse,
  fillGeometry,
  fillRectangle,
  fillRoundedRectangle,
  isColor,
  setTransform
} from "./canvas/draw.ts";
export { IDENTITY, multiply, rotation, scaling, translation } from "./geometry/matrix.ts";
export type { Command } from "./canvas/painter.ts";
export { drawingPainter, Painter, Recording } from "./canvas/painter.ts";
export type { Figure } from "./canvas/resources.ts";
export {
  bitmapFromColors,
  circleGeometry,
  createRenderTarget,
  createTextFormat,
  loadBitmap,
  pixelAt,
  polylineGeometry,
  readPixels,
  roundedRectangleGeometry,
  sharedDevice
} from "./canvas/resources.ts";
