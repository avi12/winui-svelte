import { isFrameworkElement, parentElementOf } from "#src/win2d/element/element-guard.js";
import { anchorPin, AnchorProperty } from "#src/css/translate/anchor/anchor-lifecycle.js";
import type { AnchorSurface } from "#src/css/translate/anchor/anchor-lifecycle.js";
import type { AnchorHost } from "#src/css/translate/anchor/anchor-properties.js";
import type { Anchor } from "#src/css/translate/anchor/anchor-write.js";
import { keepElementPinned } from "#src/win2d/element/pinned-element.js";
import { projectAs, releaseProjected } from "#winui/lifetime";
import { Canvas } from "#winui/microsoft/ui/xaml/controls/Canvas";
import { FrameworkElement } from "#winui/microsoft/ui/xaml/FrameworkElement";

// What `right` and `bottom` mean in a window: a canvas places by Canvas.Left and
// Canvas.Top only, so both are computed from the sizes and written again when
// one changes.

const NOT_A_CANVAS = "winui-svelte: right and bottom place an element only in a canvas; in a grid cell use justify-self: end or align-self: end";

function surfaceOf({ element, canvas }: {
  element: FrameworkElement;
  canvas: FrameworkElement;
}) {
  const properties = {
    [AnchorProperty.LEFT]: Canvas.leftProperty,
    [AnchorProperty.TOP]: Canvas.topProperty,
    [AnchorProperty.WIDTH]: FrameworkElement.widthProperty,
    [AnchorProperty.HEIGHT]: FrameworkElement.heightProperty
  };
  const writers = {
    [AnchorProperty.LEFT]: (value: number) => Canvas.setLeft(element, value),
    [AnchorProperty.TOP]: (value: number) => Canvas.setTop(element, value),
    [AnchorProperty.WIDTH](value: number) {
      element.width = value;
    },
    [AnchorProperty.HEIGHT](value: number) {
      element.height = value;
    }
  };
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
    write: ({ property, value }) => writers[property](value),
    clear: property => element.clearValue(properties[property]),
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

// A parent is told to be a canvas by whether it can be projected as one.
function isCanvas(parent: object) {
  try {
    releaseProjected(projectAs(parent, Canvas));
    return true;
  } catch {
    return false;
  }
}

function attach({ element, anchor }: {
  element: FrameworkElement;
  anchor: Anchor;
}) {
  const parent = parentElementOf(element);
  if (parent === null) {
    return null;
  }

  if (!isCanvas(parent)) {
    releaseProjected(parent);
    console.warn(NOT_A_CANVAS);
    return null;
  }

  const canvas = projectAs(parent, FrameworkElement);
  releaseProjected(parent);
  return anchorPin({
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
    if (!isFrameworkElement(control)) {
      throw new TypeError("right and bottom apply to a FrameworkElement");
    }

    return keepElementPinned({
      control,
      attach: () => attach({
        element: control,
        anchor
      })
    });
  }
} satisfies AnchorHost;
