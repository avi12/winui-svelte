import type { AttributeTarget } from "./host-types.ts";
import { ATTACHED_SEPARATOR } from "./registry.ts";
import { isNumeric } from "#src/renderer/tree/markup.js";
import { registeredControl } from "./registry.ts";
import { kebabCase } from "#src/renderer/tree/markup.js";
import { pascalCase } from "#src/renderer/tree/markup.js";
import type { ElementAttributeTarget, WinuiElement } from "./host-types.ts";
import type { UIElement } from "#src/winui.js";
import { controlsOf, INLINES_PROPERTY, isAttachedName, isFrameworkElement, isLooseChild, isPropertyElement, propertyName } from "./registry.ts";

import { childrenChanged } from "./panel-watch.ts";
import { holdSync } from "./sync-hold.ts";
import { childSlots, contentOf, elementProperties, elementsOf, inlinesOf, makeCollection, place, syncCollection, textOf } from "./content.ts";
import { call, read, vectorOf, write } from "#src/renderer/host/values/reflect.js";
import { parentElement } from "#src/renderer/tree/tree.js";

// Fills the property a <property> element names on its parent's control: a
// collection with its controls (an inline collection with its text as Runs
// too), a string with its text, any other property with its first control,
// or else its text, boxed.
function syncProperty({ element, control, name }: {
  element: WinuiElement;
  control: UIElement;
  name: string;
}) {
  if (isAttachedName(name)) {
    applyAttached({
      control,
      name,
      value: contentOf(element)
    });
    return;
  }

  makeCollection({
    element,
    control,
    name
  });
  const current = read(control, name);
  const collection = vectorOf(current);
  const isElementSlot = isFrameworkElement(control) && elementProperties.has(name);
  const isCollection = collection !== null;
  if (isCollection) {
    const isInlines = name === INLINES_PROPERTY;
    const children = isElementSlot ? elementsOf(element) : element.children.flatMap(controlsOf);
    syncCollection({
      element,
      collection,
      wanted: isInlines ? inlinesOf(element) : children
    });
    childrenChanged(control);
    return;
  }

  const isText = typeof current === "string";
  if (isText) {
    write(control, name, textOf(element));
    return;
  }

  place({
    control,
    name,
    value: isElementSlot ? elementsOf(element)[0] ?? null : contentOf(element)
  });
}

/**
 * Takes out what a <property> element that is gone put in: its controls from
 * a collection, or the value of any other property.
 *
 * @param options - The <property> element, the control it filled, and the property.
 */
export function clearProperty({ element, control, name }: {
  element: WinuiElement;
  control: UIElement;
  name: string;
}) {
  if (isAttachedName(name)) {
    applyAttached({
      control,
      name,
      value: null
    });
    return;
  }

  const current = read(control, name);
  const collection = vectorOf(current);
  const isValue = collection === null;
  if (isValue) {
    write(control, name, typeof current === "string" ? "" : null);
    return;
  }

  for (const placed of element.native.placed) {
    call(collection, "removeAt", Number(call(collection, "indexOf", placed)));
  }

  element.native.placed = [];
}

// The <property> children of an element, each filling its property; one
// that is gone, or now names another, gives its property back.
function syncProperties({ element, control }: Omit<ElementAttributeTarget, "value">) {
  const current = new Map<string, WinuiElement>();
  for (const child of element.children.filter(isPropertyElement)) {
    const name = propertyName(child);
    const isNamed = name !== null;
    if (isNamed) {
      current.set(name, child);
    }
  }

  for (const [name, previous] of element.native.properties) {
    const isGone = current.get(name) !== previous;
    if (isGone) {
      clearProperty({
        element: previous,
        control,
        name
      });
    }
  }

  element.native.properties = current;
  for (const [name, child] of current) {
    syncProperty({
      element: child,
      control,
      name
    });
  }
}

// Brings the native control's children in line with the tree. A <property>
// element's children fill its parent's property; an element's own children go
// in the first of childSlots its control has, when it has some or just had
// (a generated component's element holds only <property> elements, so a
// property the app set is never emptied for want of children).
/** Makes a control match its node. */
export function sync(element: WinuiElement) {
  if (holdSync(element)) {
    return;
  }

  if (isPropertyElement(element)) {
    syncParent(element);
    return;
  }

  const control = element.native.control;
  if (!control) {
    return;
  }

  const hasLooseChildren = element.children.some(isLooseChild);
  const isSlotChanged = hasLooseChildren || element.native.hasLooseChildren;
  element.native.hasLooseChildren = hasLooseChildren;

  if (isSlotChanged) {
    childSlots.find(([property]) => property in control)?.[1]({
      element,
      control
    });
  }

  syncProperties({
    element,
    control
  });
}

/** Makes the parent of a node match it. */
export function syncParent(element: WinuiElement) {
  const parent = parentElement(element);
  if (parent) {
    sync(parent);
  }
}


/** Sets an attached property. */
export function applyAttached({ control, name, value }: AttributeTarget) {
  const [owner = "", attached = ""] = name.split(ATTACHED_SEPARATOR);
  const isNumber = typeof value === "string" && isNumeric(value);
  call(registeredControl(kebabCase(owner)), `set${pascalCase(attached)}`, control, isNumber ? Number(value) : value);
}
