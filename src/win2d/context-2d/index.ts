// The opt-in HTML Canvas 2D API over Win2D: `winui-svelte/win2d/context-2d`.
// An app that imports only `winui-svelte/win2d` bundles none of it.

export { default as Canvas2D } from "./element/Canvas2D.svelte";
export type { Canvas2DProps } from "./element/canvas-2d-props.ts";
export type { BoundingRectangle, CanvasElementOptions, CanvasEvent, CanvasListener, ListenerOptions } from "./element/canvas-element.ts";
export { CanvasElement, createCanvas2D } from "./element/canvas-element.ts";
export { Context2D } from "./context.ts";
export type { ImageSource, TextMetrics, TransformMatrix } from "./context.ts";
export { ImageData } from "./content/image-data.ts";
export { CanvasGradient, CanvasPattern } from "./paint/paint.ts";
export type { CornerRadius, MatrixInit } from "./geometry/path.ts";
export { Path2D } from "./geometry/path.ts";
