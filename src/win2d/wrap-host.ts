import { isFrameworkElement } from "./element-guard.ts";
import { keepPinned } from "#src/css/translate/sticky-lifecycle.js";
import { WrapAxis, wrapChildren } from "#src/css/translate/wrap-layout.js";
import type { WrapContainer } from "#src/css/translate/wrap-layout.js";
import type { WrapHost } from "#src/css/translate/wrap-properties.js";
import { WrapDirection } from "#src/css/translate/wrap-write.js";
import { projectAs, releaseProjected } from "#winui/lifetime";
import { Canvas } from "#winui/microsoft/ui/xaml/controls/Canvas";
import type { UIElementCollection } from "#winui/microsoft/ui/xaml/controls/UIElementCollection";
import { FrameworkElement } from "#winui/microsoft/ui/xaml/FrameworkElement";
import type { UIElement } from "#winui/microsoft/ui/xaml/UIElement";

// What a wrapping canvas means in a window: after each layout the children's
// desired sizes are laid out in lines, as their Canvas.Left and Canvas.Top.

function containerOf({ canvas, collection, direction }: {
  canvas: Canvas;
  collection: UIElementCollection;
  direction: WrapDirection;
}) {
  const isRow = direction === WrapDirection.ROW;
  return {
    available: () => isRow ? canvas.actualWidth : canvas.actualHeight,
    children: () => Array.from({ length: collection.size }, (_unused, iChild) => collection.getAt(iChild)),
    contains: child => collection.indexOf(child) >= 0,
    size: child => child.desiredSize,
    position: ({ child, axis }) => axis === WrapAxis.X ? Canvas.getLeft(child) : Canvas.getTop(child),
    place({ child, axis, value }) {
      const isHorizontal = axis === WrapAxis.X;
      if (isHorizontal) {
        Canvas.setLeft(child, value);
        return;
      }

      Canvas.setTop(child, value);
    },
    clear(child) {
      child.clearValue(Canvas.leftProperty);
      child.clearValue(Canvas.topProperty);
    },
    release: child => releaseProjected(child),
    isExtentAuthored: () => !Number.isNaN(isRow ? canvas.height : canvas.width),
    setExtent(value) {
      if (isRow) {
        canvas.height = value;
        return;
      }

      canvas.width = value;
    },
    clearExtent: () => canvas.clearValue(isRow ? FrameworkElement.heightProperty : FrameworkElement.widthProperty)
  } satisfies WrapContainer<UIElement>;
}

/** What the CSS runtime wraps the children of a `<canvas>` with in a window. */
export const nativeWrapHost = {
  wrap({ control, wrap }) {
    if (!isFrameworkElement(control)) {
      throw new TypeError("flex-wrap applies to a <canvas>");
    }

    return keepPinned({
      isLoaded: () => control.isLoaded,
      onLoaded: handler => control.onLoaded(handler),
      onUnloaded: handler => control.onUnloaded(handler),
      onLayoutUpdated: handler => control.onLayoutUpdated(handler),
      attach() {
        // projectAs throws for a control that is no Canvas.
        const canvas = projectAs(control, Canvas);
        const collection = canvas.children;
        const wrapping = wrapChildren({
          container: containerOf({
            canvas,
            collection,
            direction: wrap.direction
          }),
          wrap
        });
        wrapping.refresh();
        return {
          refresh: wrapping.refresh,
          release() {
            wrapping.release();
            releaseProjected(collection);
            releaseProjected(canvas);
          }
        };
      }
    });
  }
} satisfies WrapHost;
