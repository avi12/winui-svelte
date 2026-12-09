import type { Painting } from "./watch-size.ts";
import { watchSize } from "./watch-size.ts";
import { isFrameworkElement } from "#src/win2d/element/element-guard.js";
import { projectAs } from "#winui/lifetime";
import { Border } from "#winui/microsoft/ui/xaml/controls/Border";
import { ContentPresenter } from "#winui/microsoft/ui/xaml/controls/ContentPresenter";
import { Control } from "#winui/microsoft/ui/xaml/controls/Control";
import { Panel } from "#winui/microsoft/ui/xaml/controls/Panel";
import type { DependencyProperty } from "#winui/microsoft/ui/xaml/DependencyProperty";
import type { Brush } from "#winui/microsoft/ui/xaml/media/Brush";

// The Background of an element, as a value of the element's own: Background is
// declared separately by each of these classes.
function slotOf({ element, property }: {
  element: {
    background: Brush;
    clearValue(property: DependencyProperty): void;
  };
  property: DependencyProperty;
}) {
  return {
    set(brush: Brush) {
      element.background = brush;
    },
    clear() {
      element.clearValue(property);
    }
  };
}

const SLOTS = [
  (control: object) => slotOf({
    element: projectAs(control, Border),
    property: Border.backgroundProperty
  }),
  (control: object) => slotOf({
    element: projectAs(control, Panel),
    property: Panel.backgroundProperty
  }),
  (control: object) => slotOf({
    element: projectAs(control, Control),
    property: Control.backgroundProperty
  }),
  (control: object) => slotOf({
    element: projectAs(control, ContentPresenter),
    property: ContentPresenter.backgroundProperty
  })
];

function backgroundOf(control: object) {
  for (const slot of SLOTS) {
    try {
      return slot(control);
    } catch {
      // Not this class: QueryInterface refused it.
    }
  }

  throw new TypeError("background-image applies to an element that has a Background");
}

/**
 * Sets an element's Background to what `paintingOf` makes for its size, again
 * after a resize that changes it; returns what takes the Background off.
 */
export function paintBackground({ control, paintingOf }: {
  control: object;
  paintingOf(box: {
    width: number;
    height: number;
    scale: number;
  }): Painting<Brush>;
}) {
  if (!isFrameworkElement(control)) {
    throw new TypeError("background-image applies to a FrameworkElement");
  }

  const background = backgroundOf(control);
  const unsubscribe = watchSize({
    size: () => ({
      width: control.actualWidth,
      height: control.actualHeight
    }),
    subscribe: handler => control.onSizeChanged(handler),
    paintingOf: box => paintingOf({
      ...box,
      scale: control.xamlRoot?.rasterizationScale ?? 1
    }),
    show: brush => background.set(brush)
  });
  return () => {
    unsubscribe();
    background.clear();
  };
}
