export type { DisplayAreaInfo, DisplayMonitorInfo, DisplaysOptions, DisplaySource, PixelRectangle } from "./displays.svelte.ts";
export { displays, getDisplayMonitors, leftToRight, windowsDisplaySource } from "./displays.svelte.ts";
export { DEFAULT_REFRESH_RATE, refreshRateOf } from "./refresh-rate.ts";
export { DisplayMonitorConnectionKind } from "#src/devices/bindings.js";
export { activeDisplayId, displayAtBounds, displayIdUnderCursor } from "./display-at-bounds.ts";
