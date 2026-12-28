import { placedWriters } from "./placed-writers.ts";
import { parentCanvasOf } from "./parent-canvas.ts";
import { requireFrameworkElement } from "#src/win2d/element/element-guard.js";
import { anchorPin } from "#src/css/translate/anchor/anchor-lifecycle.js";
import type { AnchorSurface } from "#src/css/translate/anchor/anchor-lifecycle.js";
import type { AnchorHost } from "#src/css/translate/anchor/anchor-properties.js";
import type { Anchor } from "#src/css/translate/anchor/anchor-write.js";
import { keepElementPinned } from "#src/win2d/element/pinned-element.js";
import { releaseProjected } from "#winui/lifetime";
import type { FrameworkElement } from "#winui/microsoft/ui/xaml/FrameworkElement";

// What `right` and `bottom` mean in a window: a canvas places by Canvas.Left and
// Canvas.Top only, so both are computed from the sizes and written again when
// one changes.

const NOT_A_CANVAS = "winui-svelte: right and bottom place an element only in a canvas; in a grid cell use justify-self: end or align-self: end";

function surfaceOf({ element, canvas }: {
  element: FrameworkElement;
  canvas: FrameworkElement;
}) {
  const writers = placedWriters(element);
  return {
    measure() {
      const { left, top, right, bottom } = element.margin;
      return {
        parent: {
          width: canvas.actualWidth,
          height: canvas.actualHeight
        },
        desired: element.desiredSize,
        margin: {
          width: left + right,
          height: top + bottom
        }
      };
    },
    write: ({ property, value }) => writers.get(property)?.write(value),
    clear(property) {
      const writer = writers.get(property);
      if (writer !== undefined) {
        element.clearValue(writer.dependency);
      }
    },
    onSizeChanged(handler) {
      const stops = [canvas, element].map(target => target.onSizeChanged(handler));
      return () => {
        for (const stop of stops) {
          stop();
        }
      };
    },
    release: () => releaseProjected(canvas)
  } satisfies AnchorSurface;
}

function attach({ element, anchor }: {
  element: FrameworkElement;
  anchor: Anchor;
}) {
  const canvas = parentCanvasOf({
    element,
    warning: NOT_A_CANVAS
  });
  return canvas === null ? null : anchorPin({
    anchor,
    surface: surfaceOf({
      element,
      canvas
    })
  });
}

/** What the CSS runtime anchors elements to their canvas with in a window. */
export const nativeAnchorHost = {
  anchor({ control, anchor }) {
    const element = requireFrameworkElement({
      value: control,
      applies: "right and bottom apply"
    });

    return keepElementPinned({
      control: element,
      attach: () => attach({
        element,
        anchor
      })
    });
  }
} satisfies AnchorHost;
