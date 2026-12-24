import { parentCanvasOf } from "./parent-canvas.ts";
import { anchoredPin, PlacedProperty } from "#src/css/translate/anchor/anchored/anchored-lifecycle.js";
import type { AnchoredSurface } from "#src/css/translate/anchor/anchored/anchored-lifecycle.js";
import type { AnchoredBox } from "#src/css/translate/anchor/anchored/anchored-box.js";
import type { Rectangle } from "#src/css/translate/anchor/anchored/anchored-geometry.js";
import { createAnchorRegistry } from "#src/css/translate/anchor/anchored/anchor-registry.js";
import type { AnchoredHost } from "#src/css/translate/anchor/anchored/anchored-properties.js";
import { isFrameworkElement, parentElementOf } from "#src/win2d/element/element-guard.js";
import { keepElementPinned } from "#src/win2d/element/pinned-element.js";
import { nearestScrollViewer } from "./scroll-host.ts";
import { identityOf } from "#src/winrt/native-identity.js";
import { projectAs, releaseProjected } from "#winui/lifetime";
import { Canvas } from "#winui/microsoft/ui/xaml/controls/Canvas";
import { FrameworkElement } from "#winui/microsoft/ui/xaml/FrameworkElement";
import { VisualTreeHelper } from "#winui/microsoft/ui/xaml/media/VisualTreeHelper";
import { UIElement } from "#winui/microsoft/ui/xaml/UIElement";

// What CSS anchor positioning means in a window: the anchor's rectangle is read
// in the canvas's coordinates after each layout and as it scrolls, and the
// element's Canvas.Left and Canvas.Top are written when they changed.

const NOT_A_CANVAS = "winui-svelte: an element placed by an anchor must be in a <canvas>, the only panel that places by coordinates (one laid over the content is enough: it takes no room of its own)";

// The visual tree from an element up, the element first.
function* ancestorsOf(element: object) {
  let current: object | null = element;
  while (current !== null) {
    yield current;

    const parent: object | null | undefined = isFrameworkElement(current) ? parentElementOf(current) : VisualTreeHelper.getParent(projectAs(current, UIElement));
    current = parent ?? null;
  }
}

const registry = createAnchorRegistry({
  identityOf,
  ancestorsOf
});

function boundsIn({ element, origin }: {
  element: FrameworkElement;
  origin: FrameworkElement;
}) {
  return element.transformToVisual(origin).transformBounds({
    x: 0,
    y: 0,
    width: element.actualWidth,
    height: element.actualHeight
  }) satisfies Rectangle;
}

function isOverlapping({ first, second }: {
  first: Rectangle;
  second: Rectangle;
}) {
  const isAcross = first.x < second.x + second.width && second.x < first.x + first.width;
  const isAlong = first.y < second.y + second.height && second.y < first.y + first.height;
  return isAcross && isAlong;
}

// Whether the scroll viewer around an anchor, if there is one, shows any of it.
function isInView({ element, origin }: {
  element: FrameworkElement;
  origin: FrameworkElement;
}) {
  const scroller = nearestScrollViewer(element);
  if (scroller === null) {
    return true;
  }

  const isShown = isOverlapping({
    first: boundsIn({
      element,
      origin
    }),
    second: boundsIn({
      element: scroller,
      origin
    })
  });
  releaseProjected(scroller);
  return isShown;
}

function writersOf(element: FrameworkElement) {
  return new Map<PlacedProperty, {
    readonly dependency: Parameters<FrameworkElement["clearValue"]>[0];
    write(value: number): void;
  }>([
    [PlacedProperty.LEFT, {
      dependency: Canvas.leftProperty,
      write: value => Canvas.setLeft(element, value)
    }],
    [PlacedProperty.TOP, {
      dependency: Canvas.topProperty,
      write: value => Canvas.setTop(element, value)
    }],
    [PlacedProperty.WIDTH, {
      dependency: FrameworkElement.widthProperty,
      write(value) {
        element.width = value;
      }
    }],
    [PlacedProperty.HEIGHT, {
      dependency: FrameworkElement.heightProperty,
      write(value) {
        element.height = value;
      }
    }],
    [PlacedProperty.MIN_WIDTH, {
      dependency: FrameworkElement.minWidthProperty,
      write(value) {
        element.minWidth = value;
      }
    }],
    [PlacedProperty.MIN_HEIGHT, {
      dependency: FrameworkElement.minHeightProperty,
      write(value) {
        element.minHeight = value;
      }
    }],
    [PlacedProperty.MAX_WIDTH, {
      dependency: FrameworkElement.maxWidthProperty,
      write(value) {
        element.maxWidth = value;
      }
    }],
    [PlacedProperty.MAX_HEIGHT, {
      dependency: FrameworkElement.maxHeightProperty,
      write(value) {
        element.maxHeight = value;
      }
    }]
  ]);
}

// The anchors the box names, each heard as it scrolls; the names are looked up again when an anchor comes or goes.
function watchAnchors({ element, handler }: {
  element: FrameworkElement;
  handler(): void;
}) {
  const stops = new Map<unknown, () => void>();
  return {
    watch(anchor: FrameworkElement) {
      const identity = identityOf(anchor);
      if (!stops.has(identity)) {
        stops.set(identity, anchor.onEffectiveViewportChanged(handler));
      }
    },
    stop() {
      for (const stop of stops.values()) {
        stop();
      }

      stops.clear();
    },
    find(name: string) {
      const anchor = registry.find({
        element,
        name
      });
      return isFrameworkElement(anchor) && anchor.isLoaded ? anchor : null;
    }
  };
}

function surfaceOf({ element, canvas }: {
  element: FrameworkElement;
  canvas: FrameworkElement;
}) {
  const writers = writersOf(element);
  let onMoved: (() => void) | null = null;
  const watcher = watchAnchors({
    element,
    handler: () => onMoved?.()
  });
  return {
    container(isFixed) {
      const { content } = canvas.xamlRoot;
      const isWindow = isFixed && isFrameworkElement(content);
      return isWindow ? boundsIn({
        element: content,
        origin: canvas
      }) : {
        x: 0,
        y: 0,
        width: canvas.actualWidth,
        height: canvas.actualHeight
      };
    },
    measure() {
      const { left, top, right, bottom } = element.margin;
      const { width, height } = element.desiredSize;
      return {
        desired: {
          width: width - left - right,
          height: height - top - bottom
        },
        margin: {
          left,
          top
        }
      };
    },
    anchor(name) {
      const anchor = watcher.find(name);
      if (anchor === null) {
        return null;
      }

      watcher.watch(anchor);
      return {
        rectangle: boundsIn({
          element: anchor,
          origin: canvas
        }),
        isVisible: isInView({
          element: anchor,
          origin: canvas
        })
      };
    },
    write: ({ property, value }) => writers.get(property)?.write(value),
    clear(property) {
      const writer = writers.get(property);
      const isWritten = writer !== undefined;
      if (isWritten) {
        element.clearValue(writer.dependency);
      }
    },
    setHidden(isHidden) {
      if (isHidden) {
        element.opacity = 0;
        element.isHitTestVisible = false;
        return;
      }

      element.clearValue(UIElement.opacityProperty);
      element.clearValue(UIElement.isHitTestVisibleProperty);
    },
    onAnchorsMoved(handler) {
      onMoved = handler;
      const stopRegistry = registry.watch(handler);
      return () => {
        stopRegistry();
        watcher.stop();
      };
    },
    release: () => releaseProjected(canvas)
  } satisfies AnchoredSurface;
}

function attach({ element, box }: {
  element: FrameworkElement;
  box: AnchoredBox;
}) {
  const canvas = parentCanvasOf({
    element,
    warning: NOT_A_CANVAS
  });
  return canvas === null ? null : anchoredPin({
    box,
    surface: surfaceOf({
      element,
      canvas
    })
  });
}

/** What the CSS runtime places elements by their anchors with in a window. */
export const nativeAnchoredHost = {
  name: ({ control, names }) => registry.addAnchor({
    element: control,
    names
  }),
  scope: ({ control, names }) => registry.addScope({
    element: control,
    names
  }),
  place({ control, box }) {
    if (!isFrameworkElement(control)) {
      throw new TypeError("position-area and anchor() apply to a FrameworkElement");
    }

    return keepElementPinned({
      control,
      attach: () => attach({
        element: control,
        box
      })
    });
  }
} satisfies AnchoredHost;
