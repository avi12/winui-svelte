import type { Painting } from "./watch-size.ts";
import { watchSize } from "./watch-size.ts";
import { sidesOf } from "#src/win2d/element/element-boxes.js";
import { isFrameworkElement } from "#src/win2d/element/element-guard.js";
import { read } from "#src/renderer/host/values/reflect.js";
import { projectAs } from "#winui/lifetime";
import { Border } from "#winui/microsoft/ui/xaml/controls/Border";
import { BackgroundSizing } from "#winui/microsoft/ui/xaml/controls/BackgroundSizing";
import { ContentPresenter } from "#winui/microsoft/ui/xaml/controls/ContentPresenter";
import { Control } from "#winui/microsoft/ui/xaml/controls/Control";
import { Panel } from "#winui/microsoft/ui/xaml/controls/Panel";
import type { FrameworkElement } from "#winui/microsoft/ui/xaml/FrameworkElement";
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

/** What an element's Background covers: the size inside its border, or the whole one with BackgroundSizing="OuterBorderEdge". */
function paintedBox(control: FrameworkElement) {
  const isWhole = read(control, "backgroundSizing") === BackgroundSizing.OuterBorderEdge;
  const border = isWhole ? null : sidesOf({
    element: control,
    property: "borderThickness"
  });
  const element = {
    width: control.actualWidth,
    height: control.actualHeight
  };
  return {
    x: border?.left ?? 0,
    y: border?.top ?? 0,
    width: element.width - (border?.left ?? 0) - (border?.right ?? 0),
    height: element.height - (border?.top ?? 0) - (border?.bottom ?? 0),
    element
  };
}

/** What a Background is painted on: the box it covers, where that is in the element, the element's own size, and the pixels of the screen to a px. */
export interface PaintedBox extends ReturnType<typeof paintedBox> {
  readonly scale: number;
}

/**
 * Sets an element's Background to what `paintingOf` makes for the box it
 * covers, again after a resize (or, with `isThemed`, a change of the theme) that
 * changes it; returns what takes the Background off.
 */
export function paintBackground({ control, isThemed = false, paintingOf }: {
  control: object;
  isThemed?: boolean;
  paintingOf(box: PaintedBox): Painting<Brush>;
}) {
  if (!isFrameworkElement(control)) {
    throw new TypeError("background-image applies to a FrameworkElement");
  }

  const background = backgroundOf(control);
  const unsubscribe = watchSize({
    size: () => paintedBox(control),
    subscribe(handler) {
      const stops = [control.onSizeChanged(handler), ...isThemed ? [control.onActualThemeChanged(handler)] : []];
      return () => {
        for (const stop of stops) {
          stop();
        }
      };
    },
    paintingOf: () => paintingOf({
      ...paintedBox(control),
      scale: control.xamlRoot?.rasterizationScale ?? 1
    }),
    show: brush => background.set(brush)
  });
  return () => {
    unsubscribe();
    background.clear();
  };
}
