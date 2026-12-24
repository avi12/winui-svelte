import type { FrameworkElement } from "#winui/microsoft/ui/xaml/FrameworkElement";
import { control } from "winui-svelte";

// Each element the test asks about, by name, with the scene its place is read in.
const elements = new Map<string, {
  readonly element: FrameworkElement;
  readonly scene: string;
}>();
const scenes = new Map<string, FrameworkElement>();
const extras = new Map<string, () => unknown>();

/** Names the panel other elements are measured in. */
export function scene(name: string) {
  return control<FrameworkElement>(element => {
    scenes.set(name, element);
  });
}

/** Names an element to measure, in the scene named before the slash (`cell/box`). */
export function measured(name: string) {
  return control<FrameworkElement>(element => {
    elements.set(name, {
      element,
      scene: name.slice(0, name.indexOf("/"))
    });
  });
}

/** Adds a value to the measures. */
export function extra({ name, read }: {
  name: string;
  read(): unknown;
}) {
  extras.set(name, read);
}

function boundsOf({ element, scene: sceneName }: {
  element: FrameworkElement;
  scene: string;
}) {
  const origin = scenes.get(sceneName);
  if (origin === undefined) {
    return null;
  }

  const { x, y } = element.transformToVisual(origin).transformPoint({
    x: 0,
    y: 0
  });
  return {
    x,
    y,
    width: element.actualWidth,
    height: element.actualHeight,
    opacity: element.opacity
  };
}

/** Where every named element is now. */
export function measureAll() {
  return {
    ...Object.fromEntries([...elements].map(([name, entry]) => [name, boundsOf(entry)])),
    ...Object.fromEntries([...extras].map(([name, read]) => [name, read()]))
  };
}
