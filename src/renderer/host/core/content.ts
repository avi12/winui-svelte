import { htmlWhitespaceRun } from "./registry.ts";
import type { ChildSlotHandler, ElementAttributeTarget, WinuiElement, WinuiNative } from "./host-types.ts";
import { textTransforms } from "#src/css/runtime/sheets/text-transforms.js";
import { NodeType, parentElement } from "#src/renderer/tree/tree.js";
import type { NativeValue } from "#src/winrt/native-value.js";
import { duringStructureSync, runningFlush } from "#src/renderer/host/structure-sync.js";
import { call, read, write } from "#src/renderer/host/values/reflect.js";
import type { KeyedItems } from "#src/renderer/list/keyed-list.js";
import { controlsOf, isControlClass, isFrameworkElement, PROPERTY_COLLECTION_ATTRIBUTE, registeredControl } from "./registry.ts";
import { syncKeyed } from "#src/renderer/list/keyed-list.js";
import { boxed } from "#src/renderer/host/values/values.js";
import type { TreeNode } from "#src/renderer/tree/tree.js";
import { Run } from "#src/winui.js";
import { childrenChanged } from "./panel-watch.ts";
import type { UIElement } from "#src/winui.js";

// The text with the element's `text-transform`; the source text stays in the
// tree. A component writes its text in a <property> element, which has no
// control of its own: the transform is its parent's.
function shown({ element, text }: {
  element: WinuiElement;
  text: string;
}) {
  const control = element.native.control ?? parentElement(element)?.native.control ?? element;
  return textTransforms.get(control)?.(text) ?? text;
}

// An element's text as a browser would show it: whitespace runs collapsed to
// one space and the ends trimmed. A no-break space is kept, as in HTML.
/** The text a node shows. */
export function textOf(element: WinuiElement) {
  const raw = element.children.map(child => child.type === NodeType.TEXT ? child.value : "").join("");
  return shown({
    element,
    text: raw.replaceAll(htmlWhitespaceRun, " ").replace(/^ | $/gu, "")
  });
}

// Each control's key in the panels it is placed in.
const controlKeys = new WeakMap<object, string>();

let nextControlKey = 0;

function keyOf(control: object) {
  const existing = controlKeys.get(control);
  const isKeyed = existing !== undefined;
  if (isKeyed) {
    return existing;
  }

  const key = String(nextControlKey);
  nextControlKey++;
  controlKeys.set(control, key);
  return key;
}

// The flush each `placed` was last read back from its collection in.
const resyncedIn = new WeakMap<object[], object>();

// A control can reorder (a tab strip's tabs, a tree's nodes) or drop its own
// items without telling the renderer. `placed` is put back in the collection's
// order, found through the collection's own indexOf: it compares the controls
// themselves, where a read hands back a new wrapper every time. A control the
// collection dropped has position -1, which is no array index: it is left out
// with the holes. Once in a flush is enough: until it ends, only the renderer
// changes the collection, and keeps `placed` with it.
function resyncPlaced({ placed, collection }: {
  placed: object[];
  collection: NativeValue;
}) {
  const flush = runningFlush();
  const isCurrent = resyncedIn.get(placed) === flush;
  if (isCurrent) {
    return;
  }

  resyncedIn.set(placed, flush);

  const ordered: object[] = [];
  for (const control of placed) {
    const position = Number(call(collection, "indexOf", control));
    ordered[position] = control;
  }

  placed.splice(0, placed.length, ...ordered.filter(() => true));
}

// The native collection as keyed-list sees it, read through `placed`: a
// collection hands back a new wrapper for a control on every read.
function placedItems({ element, collection }: {
  element: WinuiElement;
  collection: NativeValue;
}) {
  const placed = element.native.placed;
  resyncPlaced({
    placed,
    collection
  });
  return {
    get size() {
      return placed.length;
    },
    getAt(index) {
      const control = placed[index];
      if (!control) {
        throw new RangeError(`nothing is placed at ${index}`);
      }

      return control;
    },
    removeAt(index) {
      call(collection, "removeAt", index);
      placed.splice(index, 1);
    },
    insertAt(index, control) {
      call(collection, "insertAt", index, control);
      placed.splice(index, 0, control);
    }
  } satisfies KeyedItems<object>;
}

// A panel's children, or a ComboBox's items, are changed in place, moving as
// little as they can.
/** Makes a WinUI collection match the children. */
export function syncCollection({ element, collection, wanted = element.children.flatMap(controlsOf) }: {
  element: WinuiElement;
  collection: NativeValue;
  wanted?: object[];
}) {
  const byKey = new Map(wanted.map(child => [keyOf(child), child]));
  duringStructureSync(() => {
    syncKeyed({
      list: {
        items: placedItems({
          element,
          collection
        }),
        keyOf,
        create(key) {
          const child = byKey.get(key);
          if (!child) {
            throw new RangeError(`no control has key ${key}`);
          }

          return child;
        }
      },
      wantedKeys: [...byKey.keys()]
    });
  });
}

function syncText({ element, control }: Omit<ElementAttributeTarget, "value">) {
  write(control, "text", textOf(element));
}

// What a panel or a decorator shows: a value object among its children (a
// storyboard, a brush) is no element, and stays with the component that made it.
/** The element children of a node. */
export function elementsOf(element: WinuiElement) {
  return element.children.flatMap(controlsOf).filter(isFrameworkElement);
}

// The properties of an element that hold elements and nothing else.
export const elementProperties = new Set(["child", "children"]);

function syncChild({ element, control }: Omit<ElementAttributeTarget, "value">) {
  const [first = null] = elementsOf(element);
  write(control, "child", first);
}

// A control, or else the element's text, boxed.
/** What a content slot holds. */
export function contentOf(element: WinuiElement) {
  const [first] = element.children.flatMap(controlsOf);
  const text = textOf(element);
  const textContent = text === "" ? null : boxed(text);
  return first ?? textContent;
}

function syncContent({ element, control }: Omit<ElementAttributeTarget, "value">) {
  write(control, "content", contentOf(element));
}

// The first of these properties a control has says where its children go.
// Items come before text: a ComboBox has both, and its children are its items.
export const childSlots: [string, ChildSlotHandler][] = [
  ["children", ({ element, control }) => {
    syncCollection({
      element,
      collection: read(control, "children"),
      wanted: elementsOf(element)
    });
    childrenChanged(control);
  }],
  ["items", ({ element, control }) => syncCollection({
    element,
    collection: read(control, "items")
  })],
  ["text", syncText],
  ["child", syncChild],
  ["content", syncContent],
  // A control that is a collection itself (SwipeItems): its children are its items.
  ["insertAt", ({ element, control }) => syncCollection({
    element,
    collection: control
  })]
];

// What a control's collection slot holds, and the controls it should: the
// first of the slots a control has says where its children go.
function collectionSlotOf({ element, control }: Omit<ElementAttributeTarget, "value">) {
  const slot = childSlots.find(([property]) => property in control)?.[0];
  if (slot === "children") {
    return {
      collection: read(control, "children"),
      wanted: elementsOf(element)
    };
  }

  const isItems = slot === "items";
  const isCollection = slot === "insertAt";
  if (isItems || isCollection) {
    return {
      collection: isItems ? read(control, "items") : control,
      wanted: element.children.flatMap(controlsOf)
    };
  }

  return undefined;
}

/**
 * Takes out of an element's collection the controls it should no longer hold,
 * and nothing else: the first half of a sync that moves a control from one
 * container to another, which must be out of the first before the second
 * takes it.
 *
 * @param element - The element whose control's collection is looked at.
 */
export function removeUnwanted(element: WinuiElement) {
  const { control } = element.native;
  if (!control) {
    return;
  }

  const slot = collectionSlotOf({
    element,
    control
  });
  if (slot === undefined) {
    return;
  }

  const items = placedItems({
    element,
    collection: slot.collection
  });
  const wanted = new Set(slot.wanted.map(keyOf));
  let isRemoved = false;
  duringStructureSync(() => {
    for (let i = items.size - 1; i >= 0; i--) {
      const isUnwanted = !wanted.has(keyOf(items.getAt(i)));
      if (isUnwanted) {
        items.removeAt(i);
        isRemoved = true;
      }
    }
  });

  if (isRemoved) {
    childrenChanged(control);
  }
}

// The Run each text child of an inline collection is shown as.
const textRuns = new WeakMap<TreeNode<WinuiNative>, Run>();

function textRun({ node, text }: {
  node: TreeNode<WinuiNative>;
  text: string;
}) {
  const run = textRuns.get(node) ?? new Run();
  textRuns.set(node, run);
  const isChanged = run.text !== text;
  if (isChanged) {
    run.text = text;
  }

  return run;
}

interface InlinePart {
  node: TreeNode<WinuiNative>;
  text: string | null;
  control: UIElement | null;
}

function inlinePartsOf(child: TreeNode<WinuiNative>) {
  const isText = child.type === NodeType.TEXT;
  const parts: InlinePart[] = isText ? [{
    node: child,
    text: child.value.replaceAll(htmlWhitespaceRun, " "),
    control: null
  }] : controlsOf(child).map(control => ({
    node: child,
    text: null,
    control
  }));
  return parts;
}

// A text block's or a paragraph's inlines: its inline elements, and its text
// as Runs between them, whitespace collapsed as a browser shows it (the ends
// of the whole run trimmed, a space between a word and an element kept).
/** The inline elements of a text node. */
export function inlinesOf(element: WinuiElement) {
  const parts = element.children.flatMap(inlinePartsOf);
  const first = parts[0];
  const last = parts.at(-1);
  return parts.flatMap<object>(({ node, text, control }) => {
    const isControl = text === null;
    if (isControl) {
      return control === null ? [] : [control];
    }

    const isFirst = node === first?.node;
    const isLast = node === last?.node;
    const trimmedStart = isFirst ? text.replace(/^ /u, "") : text;
    const trimmed = isLast ? trimmedStart.replace(/ $/u, "") : trimmedStart;
    return trimmed === "" ? [] : [textRun({
      node,
      text: shown({
        element,
        text: trimmed
      })
    })];
  });
}

// A property WinUI leaves null gets the collection its <property> element
// names (collection="transition-collection"), once there is something to put
// in it.
/** Creates the collection a property needs. */
export function makeCollection({ element, control, name }: {
  element: WinuiElement;
  control: UIElement;
  name: string;
}) {
  const tag = element.attributes.get(PROPERTY_COLLECTION_ATTRIBUTE);
  const hasItems = element.children.some(child => controlsOf(child).length > 0);
  const isMissing = typeof tag === "string" && hasItems && read(control, name) === null;
  if (!isMissing) {
    return;
  }

  const type = registeredControl(tag);
  if (!isControlClass(type)) {
    throw new Error(`${tag} was not registered`);
  }

  write(control, name, new type());
}
