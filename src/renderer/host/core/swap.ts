import type { FragmentNode } from "#src/renderer/tree/tree.js";
import type { ParentSlotHandler, Replacement, WinuiElement, WinuiNative } from "./host-types.ts";
import { hostOf, placeHost, release } from "./lifecycle.ts";
import { isFrameworkElement, ownControlOf, registeredControl } from "./registry.ts";
import type { FrameworkElement } from "#src/winui.js";
import type { NativeValue } from "#src/winrt/native-value.js";
import { call, isRecord, read, write } from "#src/renderer/host/values/reflect.js";

/**
 * Lets go of what a mounted component's nodes hold, after Svelte's unmount,
 * and stops watching the mount target.
 *
 * @param fragment - The mount target the component was built in.
 */
export function releaseFragment(fragment: FragmentNode<WinuiNative>) {
  for (const node of fragment.children.splice(0)) {
    node.parent = null;
    release(node);
  }

  unwatchRoot(fragment);
}

/** The first control of a node. */
export function firstControl(parent: FragmentNode<WinuiNative> | WinuiElement) {
  return parent.children.flatMap(ownControlOf).find(isFrameworkElement) ?? null;
}

/**
 * The control a mounted component made first: its root.
 *
 * @param parent - The mount target, or an element, whose children hold the component.
 * @returns The first control among them.
 * @throws {Error} When the component made no control.
 */
export function rootControl(parent: FragmentNode<WinuiNative> | WinuiElement) {
  const control = firstControl(parent);
  if (!control) {
    throw new Error("the component made no control");
  }

  return control;
}

// Told the mount target's first control each time its children change.
export const rootWatchers = new WeakMap<FragmentNode<WinuiNative>, (control: FrameworkElement | null) => void>();

/**
 * Starts telling `onChange` the mount target's first control, each time its
 * children change.
 *
 * @param options - The mount target, and who to tell.
 */
export function watchRoot({ fragment, onChange }: {
  fragment: FragmentNode<WinuiNative>;
  onChange: (control: FrameworkElement | null) => void;
}) {
  rootWatchers.set(fragment, onChange);
}

/**
 * Stops telling anyone about a mount target's children.
 *
 * @param fragment - The mount target.
 */
export function unwatchRoot(fragment: FragmentNode<WinuiNative>) {
  rootWatchers.delete(fragment);
}

const gridPlacements = ["Row", "Column", "RowSpan", "ColumnSpan"];

function replaceInCollection({ collection, previous, next }: Replacement & { collection: NativeValue }) {
  const index = Number(call(collection, "indexOf", previous));
  call(collection, "removeAt", index);
  call(collection, "insertAt", index, next);
}

// Where a control placed by code sits in its parent: a panel's children, a
// border's child or a content control's content.
const parentSlots: [string, ParentSlotHandler][] = [
  ["children", ({ parent, previous, next }) => replaceInCollection({
    collection: read(parent, "children"),
    previous,
    next
  })],
  ["child", ({ parent, next }) => write(parent, "child", next)],
  ["content", ({ parent, next }) => write(parent, "content", next)]
];

function replaceInParent({ previous, next }: Replacement) {
  const parent = read(previous, "parent");
  if (!isRecord(parent)) {
    return;
  }

  const slot = parentSlots.find(([property]) => property in parent);
  if (!slot) {
    return;
  }

  const grid = registeredControl("grid");
  const isGridKnown = grid !== undefined;
  if (isGridKnown) {
    for (const placement of gridPlacements) {
      call(grid, `set${placement}`, next, call(grid, `get${placement}`, previous));
    }
  }

  slot[1]({
    parent,
    previous,
    next
  });
}

/**
 * Puts `next` where `previous` is: through the `<host>` that placed it, with
 * that host's attributes, or else in its parent control, keeping its place in
 * a grid.
 *
 * @param replacement - The control to take out, and the one to put in its place.
 */
export function swapControl({ previous, next }: Replacement) {
  const host = hostOf.get(previous);
  if (!host) {
    replaceInParent({
      previous,
      next
    });
  } else {
    placeHost({
      element: host,
      control: next
    });
  }
}
