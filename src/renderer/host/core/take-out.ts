import { childSlots, contentOf, elementsOf, inlinesOf, keyOf, placedItems } from "./content.ts";
import type { ElementAttributeTarget, WinuiElement, WinuiNative } from "./host-types.ts";
import { childrenChanged } from "./panel-watch.ts";
import { controlsOf, INLINES_PROPERTY, isAttachedName, isLooseChild, isPropertyElement, propertyName } from "./registry.ts";
import type { UIElement } from "#src/winui.js";
import { identityOf } from "#src/winrt/native-identity.js";
import type { NativeValue } from "#src/winrt/native-value.js";
import { clearProperty } from "./sync.ts";
import { duringStructureSync } from "#src/renderer/host/structure-sync.js";
import { isRecord, read, vectorOf, write } from "#src/renderer/host/values/reflect.js";
import { parentElement } from "#src/renderer/tree/tree.js";
import type { FragmentNode } from "#src/renderer/tree/tree.js";

// The first half of a sync that moves a control from one container to
// another: WinUI refuses a control that has a parent, so it must be out of the
// first before the second takes it.

/** What holds an element's children: a collection, a property of a control, or nothing that can hold a control. */
interface Slot {
  readonly control: UIElement;
  /** The control's property; undefined for a control that is a collection itself. */
  readonly name: string | undefined;
}

function slotOf(element: WinuiElement) {
  if (isPropertyElement(element)) {
    const control = parentElement(element)?.native.control;
    const name = propertyName(element);
    const isPlain = control !== undefined && control !== null && name !== null && !isAttachedName(name);
    return isPlain ? {
      control,
      name
    } satisfies Slot : undefined;
  }

  const { control, hasLooseChildren } = element.native;
  const hasChildren = hasLooseChildren || element.children.some(isLooseChild);
  const isEmpty = !control || !hasChildren;
  if (isEmpty) {
    return undefined;
  }

  const name = childSlots.find(([property]) => property in control)?.[0];
  return {
    control,
    name: name === "insertAt" ? undefined : name
  } satisfies Slot;
}

function wantedOf({ element, name }: Pick<ElementAttributeTarget, "element"> & Pick<Slot, "name">) {
  if (name === INLINES_PROPERTY) {
    return inlinesOf(element);
  }

  return name === "children" ? elementsOf(element) : element.children.flatMap(controlsOf);
}

function takeOutOfCollection({ element, collection, wanted }: {
  readonly element: WinuiElement;
  readonly collection: NativeValue;
  readonly wanted: readonly object[];
}) {
  const items = placedItems({
    element,
    collection
  });
  const keys = new Set(wanted.map(keyOf));
  let isRemoved = false;
  duringStructureSync(() => {
    for (let i = items.size - 1; i >= 0; i--) {
      const isUnwanted = !keys.has(keyOf(items.getAt(i)));
      if (isUnwanted) {
        items.removeAt(i);
        isRemoved = true;
      }
    }
  });
  return isRemoved;
}

// Empties the properties whose <property> child is gone, or now names another.
function clearGone(element: WinuiElement) {
  const { control, properties } = element.native;
  if (!control) {
    return;
  }

  for (const [name, child] of properties) {
    const isFilled = child.parent === element && isPropertyElement(child) && propertyName(child) === name;
    if (!isFilled) {
      properties.delete(name);
      clearProperty({
        element: child,
        control,
        name
      });
    }
  }
}

function removeUnwanted({ element, placed }: {
  readonly element: WinuiElement;
  readonly placed: ReadonlySet<unknown>;
}) {
  clearGone(element);

  const slot = slotOf(element);
  if (slot === undefined) {
    return;
  }

  const { control, name } = slot;
  const current = name === undefined ? control : read(control, name);
  const collection = name === undefined ? control : vectorOf(current);
  if (collection !== null) {
    const isRemoved = takeOutOfCollection({
      element,
      collection,
      wanted: wantedOf({
        element,
        name
      })
    });
    if (isRemoved) {
      childrenChanged(control);
    }

    return;
  }

  const isHeld = name !== undefined && isRecord(current);
  if (!isHeld) {
    return;
  }

  // One that goes nowhere stays until the next takes its place: a flyout is set once
  const identity = identityOf(current);
  const wanted = contentOf(element);
  const isMoved = placed.has(identity) && (wanted === null || identityOf(wanted) !== identity);
  if (isMoved) {
    write(control, name, null);
  }
}

/**
 * What takes out of an element's control the controls it should no longer
 * hold, and nothing else.
 *
 * @param options - The elements to sync, and the mount targets whose root may be another.
 * @returns The action, for each of the elements: one that has a control, or one that fills a property of its parent's.
 */
export function takeOutOf({ elements, fragments }: {
  readonly elements: readonly WinuiElement[];
  readonly fragments: Iterable<FragmentNode<WinuiNative>>;
}) {
  const placed = new Set([...elements, ...fragments].flatMap(({ children }) => children.flatMap(controlsOf)).map(identityOf));
  return (element: WinuiElement) => {
    removeUnwanted({
      element,
      placed
    });
  };
}
