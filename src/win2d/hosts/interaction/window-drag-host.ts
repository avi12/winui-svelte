import { isFrameworkElement } from "#src/win2d/element/element-guard.js";
import { WindowDrag } from "#src/css/translate/interaction/window-drag-properties.js";
import type { WindowDragHost } from "#src/css/translate/interaction/window-drag-properties.js";
import { scaledRegion } from "#src/window/appearance/chrome.js";
import { InputNonClientPointerSource } from "#winui/microsoft/ui/input/InputNonClientPointerSource";
import { NonClientRegionKind } from "#winui/microsoft/ui/input/NonClientRegionKind";
import type { FrameworkElement } from "#winui/microsoft/ui/xaml/FrameworkElement";

// `window-drag` in a window: where each such element lies is one more
// rectangle of its window's caption region (or of the passthrough region, for
// `none`), kept in step with the layout and beside the rectangles the window
// has from elsewhere (its title bar, its `dragRegions`).

type Rectangle = ReturnType<typeof scaledRegion>;

const KINDS = new Map([
  [WindowDrag.MOVE, NonClientRegionKind.Caption],
  [WindowDrag.NONE, NonClientRegionKind.Passthrough]
]);

function rectangleOf(element: FrameworkElement) {
  const { xamlRoot } = element;
  const isHidden = element.actualWidth === 0 || element.actualHeight === 0;
  if (isHidden) {
    return null;
  }

  return scaledRegion({
    region: element.transformToVisual(xamlRoot.content).transformBounds({
      x: 0,
      y: 0,
      width: element.actualWidth,
      height: element.actualHeight
    }),
    scale: xamlRoot.rasterizationScale
  });
}

function isSame({ first, second }: {
  first: Rectangle | null;
  second: Rectangle | null;
}) {
  return JSON.stringify(first) === JSON.stringify(second);
}

function keepMarked({ element, drag }: {
  element: FrameworkElement;
  drag: WindowDrag;
}) {
  const kind = KINDS.get(drag) ?? NonClientRegionKind.Caption;
  let known: InputNonClientPointerSource | null = null;
  let placed: Rectangle | null = null;

  function place(next: Rectangle | null) {
    const source = known;
    const isInPlace = isSame({
      first: placed,
      second: next
    });
    if (source === null || isInPlace) {
      return;
    }

    const others = source.getRegionRects(kind).filter(({ x, y, width, height }) => !isSame({
      first: placed,
      second: {
        x,
        y,
        width,
        height
      }
    }));
    placed = next;
    const rectangles = next === null ? others : [...others, next];
    const isEmpty = rectangles.length === 0;
    if (isEmpty) {
      source.clearRegionRects(kind);
    } else {
      source.setRegionRects(kind, rectangles);
    }
  }

  function refresh() {
    known ??= InputNonClientPointerSource.getForWindowId(element.xamlRoot.contentIslandEnvironment.appWindowId);
    place(rectangleOf(element));
  }

  if (element.isLoaded) {
    refresh();
  }

  const unsubscribers = [
    element.onLoaded(refresh),
    element.onUnloaded(() => place(null)),
    element.onLayoutUpdated(() => {
      if (element.isLoaded) {
        refresh();
      }
    })
  ];
  return () => {
    for (const unsubscribe of unsubscribers) {
      unsubscribe();
    }

    place(null);
  };
}

/** What the CSS runtime makes an element drag its window with. */
export const windowDragHost = {
  mark({ control, drag }) {
    if (!isFrameworkElement(control)) {
      throw new TypeError("window-drag applies to a FrameworkElement");
    }

    return keepMarked({
      element: control,
      drag
    });
  }
} satisfies WindowDragHost;
