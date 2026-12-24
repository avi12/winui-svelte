import { parentElementOf } from "#src/win2d/element/element-guard.js";
import { projectAs, releaseProjected } from "#winui/lifetime";
import { Canvas } from "#winui/microsoft/ui/xaml/controls/Canvas";
import { FrameworkElement } from "#winui/microsoft/ui/xaml/FrameworkElement";

// A parent is told to be a canvas by whether it can be projected as one.
function isCanvas(parent: object) {
  try {
    releaseProjected(projectAs(parent, Canvas));
    return true;
  } catch {
    return false;
  }
}

/** The canvas an element is in; null, with the warning said, for one in another panel, and null for one in none. */
export function parentCanvasOf({ element, warning }: {
  element: FrameworkElement;
  warning: string;
}) {
  const parent = parentElementOf(element);
  if (parent === null) {
    return null;
  }

  if (!isCanvas(parent)) {
    releaseProjected(parent);
    console.warn(warning);
    return null;
  }

  const canvas = projectAs(parent, FrameworkElement);
  releaseProjected(parent);
  return canvas;
}
