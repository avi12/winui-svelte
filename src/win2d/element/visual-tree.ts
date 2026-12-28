import { projectAs } from "#winui/lifetime";
import type { ProjectedType } from "#winui/lifetime";
import type { DependencyObject } from "#winui/microsoft/ui/xaml/DependencyObject";
import { VisualTreeHelper } from "#winui/microsoft/ui/xaml/media/VisualTreeHelper";

/**
 * The value projected as a class, or null when it is not one: a cast to a class
 * the value is not throws, and the callers ask "is it one".
 */
export function projectedOrNull<T extends object>({ value, type }: {
  readonly value: unknown;
  readonly type: ProjectedType<T>;
}) {
  try {
    return projectAs(value, type);
  } catch {
    return null;
  }
}

/** The visual children of an element, as the tree gives them (not projected). */
export function visualChildren(element: DependencyObject) {
  return Array.from({ length: VisualTreeHelper.getChildrenCount(element) }, (_unused, i) => VisualTreeHelper.getChild(element, i));
}
