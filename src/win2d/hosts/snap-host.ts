import { nearestScrollViewer } from "./scroll-host.ts";
import type { SnapHost } from "#src/css/runtime/queries/scrolling.js";
import { isFrameworkElement } from "#src/win2d/element/element-guard.js";
import { projectAs, releaseProjected } from "#winui/lifetime";
import { ScrollViewer } from "#winui/microsoft/ui/xaml/controls/ScrollViewer";

const ORIGIN = {
  x: 0,
  y: 0
};

/** How `@container scroll-state(snapped: ...)` finds the scroll viewer around an item in a window, and the item in it. */
export const nativeSnapHost = {
  viewerAround: item => (isFrameworkElement(item) ? nearestScrollViewer(item) : null),
  placeOf({ item, viewer }) {
    const scroller = projectAs(viewer, ScrollViewer);
    const shown = isFrameworkElement(item) ? item.transformToVisual(scroller).transformPoint(ORIGIN) : ORIGIN;
    return {
      x: shown.x + scroller.horizontalOffset,
      y: shown.y + scroller.verticalOffset
    };
  },
  release: viewer => releaseProjected(viewer)
} satisfies SnapHost;
