import { isFrameworkElement } from "#src/win2d/element/element-guard.js";
import { keepPinned } from "#src/css/translate/sticky/sticky-lifecycle.js";
import { WrapAxis, wrapChildren } from "#src/css/translate/wrap/wrap-layout.js";
import type { WrapContainer } from "#src/css/translate/wrap/wrap-layout.js";
import { WrapSelf } from "#src/css/translate/wrap/wrap-properties.js";
import type { WrapHost } from "#src/css/translate/wrap/wrap-properties.js";
import { WrapAlign, WrapDirection } from "#src/css/translate/wrap/wrap-write.js";
import { projectAs, releaseProjected } from "#winui/lifetime";
import { Canvas } from "#winui/microsoft/ui/xaml/controls/Canvas";
import type { UIElementCollection } from "#winui/microsoft/ui/xaml/controls/UIElementCollection";
import { VariableSizedWrapGrid } from "#winui/microsoft/ui/xaml/controls/VariableSizedWrapGrid";
import { FrameworkElement } from "#winui/microsoft/ui/xaml/FrameworkElement";
import type { UIElement } from "#winui/microsoft/ui/xaml/UIElement";

// What a wrapping canvas means in a window: after each layout the children's
// desired sizes are laid out in lines, as their Canvas.Left and Canvas.Top.

// A child's own alignment travels in an attached property a Canvas ignores: the
// column span for `align-self` (read by rows), the row span for `justify-self`.
const ALIGNS: readonly WrapAlign[] = Object.values(WrapAlign);

function containerOf({ canvas, collection, direction }: {
  canvas: Canvas;
  collection: UIElementCollection;
  direction: WrapDirection;
}) {
  const isRow = direction === WrapDirection.ROW;
  return {
    available: () => isRow ? canvas.actualWidth : canvas.actualHeight,
    children: () => Array.from({ length: collection.size }, (_unused, iChild) => collection.getAt(iChild)),
    crossAvailable: () => isRow ? canvas.actualHeight : canvas.actualWidth,
    alignment(child) {
      const mark = isRow ? VariableSizedWrapGrid.getColumnSpan(child) : VariableSizedWrapGrid.getRowSpan(child);
      return ALIGNS.find(align => align === mark) ?? null;
    },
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
  },
  alignSelf({ control, property, align }) {
    if (!isFrameworkElement(control)) {
      throw new TypeError(`${property} applies to an element`);
    }

    const isRowMark = property === WrapSelf.ALIGN;
    const setMark = isRowMark ? VariableSizedWrapGrid.setColumnSpan : VariableSizedWrapGrid.setRowSpan;
    setMark.call(VariableSizedWrapGrid, control, align);
    return () => control.clearValue(isRowMark ? VariableSizedWrapGrid.columnSpanProperty : VariableSizedWrapGrid.rowSpanProperty);
  }
} satisfies WrapHost;
