import { isFrameworkElement } from "#src/win2d/element/element-guard.js";
import type { InertHost } from "#src/css/translate/interaction/inert-properties.js";
import { projectAs, releaseProjected } from "#winui/lifetime";
import { AutomationProperties } from "#winui/microsoft/ui/xaml/automation/AutomationProperties";
import { AccessibilityView } from "#winui/microsoft/ui/xaml/automation/peers/AccessibilityView";
import type { FrameworkElement } from "#winui/microsoft/ui/xaml/FrameworkElement";
import { VisualTreeHelper } from "#winui/microsoft/ui/xaml/media/VisualTreeHelper";
import { UIElement } from "#winui/microsoft/ui/xaml/UIElement";

// `interactivity: inert` in a window. WinUI has no switch for the focus of a
// whole subtree, so every element in it is taken out of the tab order and out
// of the accessibility tree, and put back as it was. What is added later is
// caught when the focus reaches it: the focus is refused, and it joins the rest.

function childrenOf(element: UIElement) {
  return Array.from({ length: VisualTreeHelper.getChildrenCount(element) }, (_unused, i) => projectAs(VisualTreeHelper.getChild(element, i), UIElement));
}

// Every element from the root down, the root included.
function treeOf(root: UIElement) {
  const found: UIElement[] = [];
  const pending = [root];
  while (pending.length > 0) {
    const next = pending.pop();
    const isDone = next === undefined;
    if (isDone) {
      break;
    }

    found.push(next);
    pending.push(...childrenOf(next));
  }

  return found;
}

function silence(element: UIElement) {
  const wasTabStop = element.isTabStop;
  const view = AutomationProperties.getAccessibilityView(element);
  const isSilent = !wasTabStop && view === AccessibilityView.Raw;
  if (isSilent) {
    return null;
  }

  element.isTabStop = false;
  AutomationProperties.setAccessibilityView(element, AccessibilityView.Raw);
  return () => {
    element.isTabStop = wasTabStop;
    AutomationProperties.setAccessibilityView(element, view);
  };
}

function isolate(root: FrameworkElement) {
  const undos: (() => void)[] = [];
  const held: UIElement[] = [];

  function silenceAll() {
    for (const element of treeOf(root)) {
      const undo = silence(element);
      const isKept = undo !== null;
      if (isKept) {
        undos.push(undo);
        held.push(element);
      } else if (element !== root) {
        releaseProjected(element);
      }
    }
  }

  const unsubscribers = [
    root.onGettingFocus((_sender, args) => {
      args.tryCancel();
      silenceAll();
    }),
    root.onLoaded(silenceAll)
  ];
  silenceAll();
  return () => {
    for (const unsubscribe of unsubscribers) {
      unsubscribe();
    }

    for (const undo of undos) {
      undo();
    }

    for (const element of held.filter(each => each !== root)) {
      releaseProjected(element);
    }
  };
}

/** What the CSS runtime makes an element inert with. */
export const inertHost = {
  isolate(control) {
    if (!isFrameworkElement(control)) {
      throw new TypeError("interactivity applies to a FrameworkElement");
    }

    return isolate(control);
  }
} satisfies InertHost;
