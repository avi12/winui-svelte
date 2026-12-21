import type { NativeValue } from "#src/winrt/native-value.js";
import type { ClassHandler, PropertyElement, WinuiNative } from "./host-types.ts";
import { camelCase, GridUnit, kebabCase, pascalCase } from "#src/renderer/tree/markup.js";
import type { GridLength } from "#src/renderer/tree/markup.js";
import { autoLength, pixelLength, starLength } from "#src/renderer/host/values/values.js";
import { isRecord, read } from "#src/renderer/host/values/reflect.js";
import type { FrameworkElement, UIElement } from "#src/winui.js";
import type { TreeNode } from "#src/renderer/tree/tree.js";
import { NodeType } from "#src/renderer/tree/tree.js";
import { realmSlot } from "#src/runtime/realm-slot.js";


export const HOST_TAG = "host";

// <property name="pane">: its children fill the parent's Pane, as XAML's
// <SplitView.Pane> does. A generated component renders its children and its
// snippet props in these.
export const PROPERTY_TAG = "property";

// An element named inert-... draws nothing: it keeps its place, attributes and
// children in the tree, for code that reads the tree (the tray menu's markup).
export const INERT_TAG_PREFIX = "inert-";

const PROPERTY_NAME_ATTRIBUTE = "name";

// <property name="transitions" collection="transition-collection">: the tag of
// the class to make the property's collection from when it holds none, as
// WinUI leaves a panel's ChildrenTransitions null.
export const PROPERTY_COLLECTION_ATTRIBUTE = "collection";

// The one collection whose text children become Runs: a text block's, a
// paragraph's and a span's.
export const INLINES_PROPERTY = "inlines";

export const HOST_ATTRIBUTE = "element";

// Set by a generated component on its element: the control is placed in its
// parent only once the component has linked it (link-hold.ts).
export const LINK_ATTRIBUTE = "linked";

export const CLASS_ATTRIBUTE = "class";

export const INLINE_STYLE_ATTRIBUTE = "style";

export const ATTACHED_SEPARATOR = ".";

export const thicknessProperties = new Set(["margin", "padding", "borderThickness"]);

// The classes and enums a tag, an enum-valued attribute or an attached
// property may name, by their WinUI names (the app registers its bindings),
// and the app's class handler. They live in a realm slot, not in this
// module: a hot swap that evaluates the module again, and a thread's second
// copy of the package, would otherwise start with none of them.
interface ControlRegistry {
  readonly controls: Map<string, NativeValue>;
  classHandler: ClassHandler | null;
}

const REGISTRY_KEY = Symbol.for("winui-svelte.controls");

function isControlRegistry(value: unknown): value is ControlRegistry {
  return typeof value === "object" && value !== null && "controls" in value && value.controls instanceof Map && "classHandler" in value;
}

function controlRegistry() {
  return realmSlot<ControlRegistry>({
    key: REGISTRY_KEY,
    isValue: isControlRegistry,
    create: () => ({
      controls: new Map(),
      classHandler: null
    })
  });
}

/**
 * The class or enum registered under a tag.
 *
 * @param tag - The kebab-case tag (`stack-panel`).
 * @returns The registered value, or `undefined`.
 */
export function registeredControl(tag: string) {
  return controlRegistry().controls.get(tag);
}

/** The app's class handler (`setClassHandler`), or `null`. */
export function registeredClassHandler() {
  return controlRegistry().classHandler;
}

export const gridLengths = new Map<GridUnit, (length: GridLength) => object>([
  [GridUnit.AUTO, () => autoLength()],
  [GridUnit.PIXEL, length => pixelLength(length.value)],
  [GridUnit.STAR, length => starLength(length.value)]
]);

/**
 * Tells the renderer which WinUI classes and enums markup may name. `winui` is
 * the app's one import site of the bindings: every export it has becomes a
 * class a tag can name. A key is the class name or the tag
 * (`{ "text-block": TextBlock }`, as a component registers its own class).
 * Later calls add to earlier ones.
 *
 * @param winui - The bindings' exports, by class name or tag.
 */
export function registerControls(winui: Record<string, NativeValue>) {
  for (const [name, value] of Object.entries(winui)) {
    controlRegistry().controls.set(kebabCase(name), value);
  }
}

/**
 * Sets what an app with Styles of its own does with each `class="..."` value,
 * before the component's `<style>` rules see it.
 *
 * @param handler - The app's handler, or `null` to remove it.
 */
export function setClassHandler(handler: ClassHandler | null) {
  controlRegistry().classHandler = handler;
}

/**
 * The class name of a control as the bindings name it (`ListView`), from the
 * tag the app registered its class under rather than the class's own name,
 * which a minifier renames; a class nobody registered keeps its own name.
 *
 * @param control - A control or any other projected object.
 * @returns The name.
 */
export function classNameOf(control: object) {
  const constructor = read(Object.getPrototypeOf(control), "constructor");
  const [tag] = [...controlRegistry().controls].find(([, value]) => value === constructor) ?? [];
  return pascalCase(tag ?? String(read(constructor, "name")));
}

/** Whether a value is a control class. */
export function isControlClass(value: NativeValue): value is new () => UIElement {
  return typeof value === "function" && "prototype" in value;
}

/** Whether a value is a control. */
export function isControl(value: NativeValue): value is UIElement {
  return isRecord(value);
}

/** Whether a value is a framework element. */
export function isFrameworkElement(value: NativeValue): value is FrameworkElement {
  return isRecord(value) && "margin" in value;
}

/** The control of a node, as a list: empty for a node with none. */
export function ownControlOf(node: TreeNode<WinuiNative>) {
  const control = node.type === NodeType.ELEMENT ? node.native.control : null;
  return control === null ? [] : [control];
}

/** The controls of the children of a node that go in its control: not one still waiting to be linked. */
export function controlsOf(node: TreeNode<WinuiNative>) {
  const isAwaitingLink = node.type === NodeType.ELEMENT && node.native.isAwaitingLink;
  return isAwaitingLink ? [] : ownControlOf(node);
}

/** Whether a node stands for a property. */
export function isPropertyElement(node: TreeNode<WinuiNative>): node is PropertyElement {
  return node.type === NodeType.ELEMENT && node.name === PROPERTY_TAG;
}

// What a <property> element fills: its name attribute.
// `owner.property` (`tool-tip-service.tool-tip`) fills an attached property,
// as the attribute of that name does; any other is the control's own.
/** The property a property element stands for. */
export function propertyName(element: PropertyElement) {
  const name = element.attributes.get(PROPERTY_NAME_ATTRIBUTE);
  const isText = typeof name === "string";
  if (!isText) {
    return null;
  }

  return isAttachedName(name) ? name : camelCase(name);
}

/** Whether a name is an attached property. */
export function isAttachedName(name: string) {
  return name.includes(ATTACHED_SEPARATOR);
}

// A child of the element's own, which goes where the control's children go:
// not a <property> element, nor the comment Svelte anchors a block on, nor the
// whitespace between tags.
/** Whether a child is placed outside the slots. */
export function isLooseChild(node: TreeNode<WinuiNative>) {
  const isText = node.type === NodeType.TEXT;
  if (isText) {
    return node.value.replaceAll(htmlWhitespaceRun, "") !== "";
  }

  return node.type === NodeType.ELEMENT && !isPropertyElement(node);
}


// HTML's white-space: normal. Svelte keeps a text node's line breaks and
// indentation, which a browser collapses and WinUI would draw.
export const htmlWhitespaceRun = /[ \t\n\r\f]+/gu;
