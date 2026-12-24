import { CutSource, setCut } from "#src/css/controls/object/element-cuts.js";
import { isFrameworkElement } from "#src/win2d/element/element-guard.js";
import type { ClipInsets, OverflowClipHost } from "#src/css/translate/layout/sizing/overflow-clip-properties.js";
import type { FrameworkElement } from "#winui/microsoft/ui/xaml/FrameworkElement";

// What `overflow: hidden` means in a window for an element that does not
// scroll: UIElement.Clip, which cuts the pointer off as it cuts the pixels,
// with a rectangle written again when the element changes size.

// Past any window, for the axis that is not clipped.
const FAR = 100_000;

function rectangleOf({ element, insets }: {
  element: FrameworkElement;
  insets: ClipInsets;
}) {
  const left = insets.left ?? -FAR;
  const top = insets.top ?? -FAR;
  return {
    x: left,
    y: top,
    width: Math.max(0, element.actualWidth - left - (insets.right ?? -FAR)),
    height: Math.max(0, element.actualHeight - top - (insets.bottom ?? -FAR))
  };
}

/** What the CSS runtime clips an overflow with in a window. */
export const nativeOverflowClipHost = {
  clip({ control, insets }) {
    if (!isFrameworkElement(control)) {
      throw new TypeError("overflow: hidden applies to a FrameworkElement");
    }

    const element = control;
    function refresh() {
      setCut({
        control: element,
        source: CutSource.OVERFLOW,
        cut: rectangleOf({
          element,
          insets
        })
      });
    }

    refresh();
    const stopSizes = element.onSizeChanged(refresh);
    return () => {
      stopSizes();
      setCut({
        control: element,
        source: CutSource.OVERFLOW,
        cut: null
      });
    };
  }
} satisfies OverflowClipHost;
