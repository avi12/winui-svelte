// Windows.Graphics.Capture without the web layer: a monitor as a stream of frames that Windows pushes
// as the screen changes, read cropped and scaled on the GPU whenever the caller wants the newest one.
// `getDisplayMedia` is built on the same parts.
export { allowBorderlessCapture } from "./borderless.ts";
export type { CaptureFrame, FrameRequest, FrameSource } from "./frame.ts";
export { openFrameSource } from "./frame-source.ts";
export type { CountedFrameSource, FrameCounts, FrameSourceOptions } from "./frame-source.ts";
export { monitorItemOf } from "./monitors.ts";
export type { MonitorChoice, ResolvedMonitor } from "./monitors.ts";
export type { Rectangle, Size } from "./region.ts";
export { startTick } from "./tick.ts";
export type { TickOptions } from "./tick.ts";
