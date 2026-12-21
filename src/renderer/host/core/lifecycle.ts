import type { UIElement } from "#src/winui.js";
import { EVENT_PREFIX, eventPropName, kebabCase } from "#src/renderer/tree/markup.js";
import type { NativeValue } from "#src/winrt/native-value.js";
import { isRecord, write } from "#src/renderer/host/values/reflect.js";
import { applyProperty, disposeStyling } from "./attributes.ts";
import { applyAttribute } from "./apply-attribute.ts";
import type { WinuiElement, WinuiNative } from "./host-types.ts";
import { HOST_ATTRIBUTE, HOST_TAG, INERT_TAG_PREFIX, isControl, isControlClass, PROPERTY_TAG, registeredControl } from "./registry.ts";
import { sync, syncParent } from "./sync.ts";
import type { TreeNode } from "#src/renderer/tree/tree.js";
import { NodeType } from "#src/renderer/tree/tree.js";
import { isBackgroundRun } from "#src/window/events/background-mode.js";

// The event a lower-case name (Svelte's ontoggled) stands for: onToggled.
/** The method that subscribes to an event. */
export function eventMethod({ control, type }: {
  control: UIElement;
  type: string;
}) {
  const wanted = eventPropName(type);
  for (let prototype: NativeValue = control; isRecord(prototype); prototype = Object.getPrototypeOf(prototype)) {
    const name = Object.getOwnPropertyNames(prototype).find(key => {
      const isEventMethod = key.startsWith(EVENT_PREFIX);
      return isEventMethod && eventPropName(key.slice(EVENT_PREFIX.length)) === wanted;
    });
    const isEventFound = name !== undefined;
    if (isEventFound) {
      return name;
    }
  }

  throw new Error(`a ${control.constructor.name} has no ${type} event`);
}

// A property whose name starts with "on" (ToggleSwitch.OnContent) on a raw
// element. Svelte takes every attribute starting with "on" for an event: the
// quoted form is a compile error, and `on-content={value}` hands the host a
// wrapper that calls `value` as a handler and keeps nothing it returns. An
// inline function is handed over as it is, so `on-content={() => "On"}` is
// the form that works, read once when the element is made. A property that
// changes is set through {@attach control(...)}, as components do.
/** Applies a property named in the on form. */
export function applyPropertyNamedOn({ control, type, thunk }: {
  control: UIElement;
  type: string;
  thunk: NativeValue;
}) {
  const name = `on${type}`;
  const guidance = `${name} on a raw element must be an inline function returning the value: ${name}={() => value}`;
  if (!isThunk(thunk)) {
    throw new TypeError(guidance);
  }

  const value = valueOf({
    thunk,
    guidance
  });
  const isValueMissing = value === undefined;
  if (isValueMissing) {
    throw new TypeError(guidance);
  }

  applyProperty({
    control,
    name,
    value
  });
}

function isThunk(value: NativeValue): value is () => NativeValue {
  return typeof value === "function";
}

function valueOf({ thunk, guidance }: {
  thunk: () => NativeValue;
  guidance: string;
}) {
  try {
    return thunk();
  } catch (error) {
    throw new TypeError(guidance, { cause: error });
  }
}

// Which <host> placed each control, so a hot-swapped component's new root
// can take the old one's place with the same attributes.
export const hostOf = new WeakMap<UIElement, WinuiElement>();

function hostControl({ element, control }: {
  element: WinuiElement;
  control: NativeValue;
}) {
  // The styling belongs to the control it was made for.
  disposeStyling(element);
  const hostedControl = isControl(control) ? control : null;
  element.native.control = hostedControl;

  if (hostedControl) {
    hostOf.set(hostedControl, element);
  }
}

/** Puts a host control where the node is. */
export function placeHost({ element, control }: {
  element: WinuiElement;
  control: NativeValue;
}) {
  hostControl({
    element,
    control
  });
  for (const [name, value] of element.attributes) {
    const isHostAttribute = name === HOST_ATTRIBUTE;
    if (!isHostAttribute) {
      applyAttribute({
        element,
        name,
        value
      });
    }
  }

  // The node's own children, added before the control was there.
  sync(element);
  syncParent(element);
}

// A removed subtree is discarded, but a control placed in it from elsewhere
// (<host>) lives on and may be placed again, as a hot-swapped component does
// at once: it is taken out of the discarded control that holds it, which
// WinUI would otherwise refuse (already the child of another element).
function releaseHosts(node: TreeNode<WinuiNative>) {
  const isElement = node.type === NodeType.ELEMENT;
  if (!isElement) {
    return;
  }

  const isHostNode = node.name === HOST_TAG;
  if (isHostNode) {
    disposeStyling(node);
    node.native.control = null;
    syncParent(node);
    return;
  }

  for (const child of node.children) {
    releaseHosts(child);
  }
}

// Nothing in a removed subtree may keep its controls alive: the tree nodes
// hold them, and an event subscription is held by the control itself.
function forgetControls(node: TreeNode<WinuiNative>) {
  const isElement = node.type === NodeType.ELEMENT;
  if (!isElement) {
    return;
  }

  for (const child of node.children) {
    forgetControls(child);
  }

  for (const subscriptions of node.listeners.values()) {
    for (const unsubscribe of subscriptions.values()) {
      unsubscribe();
    }
  }

  node.listeners.clear();
  disposeStyling(node);
  node.native.control = null;
  node.native.placed.length = 0;
}

// Hosted controls first: they must leave the discarded controls that hold
// them before those are forgotten.
/** Releases a node and its subtree. */
export function release(node: TreeNode<WinuiNative>) {
  releaseHosts(node);
  forgetControls(node);
}

// A popup that may leave its window (a flyout, a menu) opens a window of its
// own, which WinUI clamps onto the nearest display; in a background run it
// stays inside the window, which is off screen.
function keepPopupInWindow(control: object) {
  const isPopup = isBackgroundRun() && "shouldConstrainToRootBounds" in control;
  if (isPopup) {
    write(control, "shouldConstrainToRootBounds", true);
  }
}

// The web wraps text at the edge of its box; a TextBlock's WinUI default (NoWrap)
// runs it past the window. A `textWrapping` prop, `white-space` or `text-wrap`
// written later still wins.
// TextWrapping.Wrap by value: importing the enum would bind it into every app,
// and host.test.ts holds the number to the enum; `text-block` and
// `rich-text-block` are the two tags that end in it.
const TEXT_WRAPPING_WRAP = 2;

const TEXT_BLOCK_SUFFIX = "text-block";

function createControl(name: string) {
  const tag = kebabCase(name);
  const type = registeredControl(tag);
  if (!isControlClass(type)) {
    throw new Error(`<${name}> is not a WinUI control registerControls was given`);
  }

  const control = new type();
  keepPopupInWindow(control);

  if (tag.endsWith(TEXT_BLOCK_SUFFIX)) {
    write(control, "textWrapping", TEXT_WRAPPING_WRAP);
  }

  return control;
}

/** Creates what a node holds on the WinUI side. */
export function createNative(name: string) {
  // <host> holds a control made elsewhere, <property> fills its parent's, an
  // inert element is read, never drawn: no control of their own.
  const isControlless = name === HOST_TAG || name === PROPERTY_TAG || name.startsWith(INERT_TAG_PREFIX);
  return {
    control: isControlless ? null : createControl(name),
    styled: null,
    placed: [],
    properties: new Map(),
    hasLooseChildren: false,
    isAwaitingLink: false
  };
}
