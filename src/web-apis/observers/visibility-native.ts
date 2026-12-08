import type { ObservedBox, ObservedControl } from "./geometry.ts";
import { isClearInTree, isClearOfWindows, isUpright } from "./visibility.ts";
import type { VisualFacts, WindowStack } from "./visibility.ts";
import { identityOf } from "#src/winrt/native-identity.js";
import { createWindowStack } from "#src/web-apis/native.js";
import { projectAs } from "#winui/lifetime";
import { Canvas } from "#winui/microsoft/ui/xaml/controls/Canvas";
import { FrameworkElement } from "#winui/microsoft/ui/xaml/FrameworkElement";
import { ElementCompositionPreview } from "#winui/microsoft/ui/xaml/hosting/ElementCompositionPreview";
import { VisualTreeHelper } from "#winui/microsoft/ui/xaml/media/VisualTreeHelper";
import { UIElement } from "#winui/microsoft/ui/xaml/UIElement";
import { Visibility } from "#winui/microsoft/ui/xaml/Visibility";

// What WinUI says of an element for the visibility an IntersectionObserver tracks.

function boundsOf(element: UIElement) {
  const { actualWidth, actualHeight, xamlRoot } = projectAs(element, FrameworkElement);
  return element.transformToVisual(xamlRoot?.content ?? element).transformBounds({
    x: 0,
    y: 0,
    width: actualWidth,
    height: actualHeight
  });
}

function isDrawn(element: UIElement) {
  return element.visibility === Visibility.Visible && element.opacity > 0;
}

const xamlFacts = {
  parent(element) {
    const parent = VisualTreeHelper.getParent(element);
    return parent === null ? null : projectAs(parent, UIElement);
  },
  children: element => Array.from(
    { length: VisualTreeHelper.getChildrenCount(element) },
    (_, i) => projectAs(VisualTreeHelper.getChild(element, i), UIElement)
  ),
  key: identityOf,
  isDrawn,
  isPlain: element => element.visibility === Visibility.Visible && element.opacity === 1 &&
    element.projection === null && element.transform3D === null &&
    ElementCompositionPreview.getElementChildVisual(element) === null,
  zIndex: element => Canvas.getZIndex(element),
  bounds: boundsOf
} satisfies VisualFacts<UIElement>;

function isTransformUpright({ element, root }: {
  element: UIElement;
  root: UIElement;
}) {
  const transform = element.transformToVisual(root);
  return isUpright({
    origin: transform.transformPoint({
      x: 0,
      y: 0
    }),
    right: transform.transformPoint({
      x: 1,
      y: 0
    }),
    down: transform.transformPoint({
      x: 0,
      y: 1
    })
  });
}

/**
 * The visibility check over WinUI and the window stack: open popups, transforms,
 * opacity, siblings painted later and windows above all count against it, and so
 * does anything that cannot be read.
 *
 * @returns Whether the box of the control (in the window's coordinates) is certainly seen as it is.
 */
export function createVisibilityCheck() {
  let stack: WindowStack | null = null;
  return ({ control, box }: {
    control: ObservedControl;
    box: ObservedBox;
  }) => {
    try {
      const element = projectAs(control, UIElement);
      const { xamlRoot } = element;
      const root = xamlRoot?.content ?? null;
      const isDetached = xamlRoot === null || root === null;
      if (isDetached) {
        return false;
      }

      const popups = VisualTreeHelper.getOpenPopupsForXamlRoot(xamlRoot);
      const isDistorted = (popups?.size ?? 0) > 0 || !isTransformUpright({
        element,
        root
      }) || !isClearInTree({
        facts: xamlFacts,
        node: element,
        box
      });
      if (isDistorted) {
        return false;
      }

      const scale = xamlRoot.rasterizationScale;
      stack ??= createWindowStack();
      return isClearOfWindows({
        stack,
        window: xamlRoot.contentIslandEnvironment.appWindowId.value,
        box: {
          x: box.x * scale,
          y: box.y * scale,
          width: box.width * scale,
          height: box.height * scale
        }
      });
    } catch {
      return false;
    }
  };
}
