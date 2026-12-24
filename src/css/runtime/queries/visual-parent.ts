import type { ContainerNative } from "./containers.ts";
import { FrameworkElement, projectAs, VisualTreeHelper } from "#src/components/generated/bindings.js";

// The element that holds another, past the places WinUI's `Parent` ends: a list
// puts its rows in containers its panel makes, which no `Parent` leads out of.

function visualParentOf(control: object) {
  try {
    const parent = VisualTreeHelper.getParent(projectAs(control, FrameworkElement));
    return parent === null ? null : projectAs(parent, FrameworkElement);
  } catch {
    return null;
  }
}

/** The same native boundary, with the visual tree's parent where an element has no other. */
export function withVisualParents<Native extends ContainerNative>(native: Native) {
  return {
    ...native,
    read(input: Parameters<ContainerNative["read"]>[0]) {
      const value = native.read(input);
      const isEnd = input.property === "parent" && (value === null || value === undefined);
      return isEnd ? visualParentOf(input.control) : value;
    }
  };
}
