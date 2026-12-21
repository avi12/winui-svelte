import type { FrameworkElement, UIElement } from "#src/winui.js";
import type { StyledElement } from "#src/css/index.js";
import type { ElementNode } from "#src/renderer/tree/tree.js";
import type { PROPERTY_TAG } from "./registry.ts";
import type { NativeValue } from "#src/winrt/native-value.js";

// The renderer for WinUI: a .svelte component's elements are
// WinUI's own controls, named in kebab case (<stack-panel>, <text-block>), so
// the window keeps native controls, Windows' light and dark and the acrylic
// backdrop. The tree itself is tree.ts; here each element's native children
// follow it (a panel's children, a border's child, a button's content, a text
// block's text).
//
//   class="card-title"          the classes the component's <style> rules match
//                               (css/), after the app's class handler has
//                               seen the string (an app with Styles of its own)
//   style="margin: 4px"         inline declarations, style:name={value} merged
//   vertical-alignment="Center" a property; a quoted value becomes the
//                               property's enum, number, flag or Thickness
//   On-content="On"            a property whose name starts with "on"
//                               (ToggleSwitch.OnContent): Svelte takes a
//                               lower-case "on" for an event, so it is
//                               spelled with a capital, or on-content={() =>
//                               "On"} (see applyPropertyNamedOn)
//   grid.column={1}             an attached property: Grid.setColumn
//   columns="Auto,*,Auto"       a grid's columns (rows= its rows)
//   ontoggled={handler}         an event: onToggled
//   <host element={control} />  a control made elsewhere, placed here
//   {@attach control(...)}      the element's control, handed to code
//                               (control.ts)

/** What a node holds on the WinUI side. */
export interface WinuiNative {
  control: UIElement | null;
  // Made when the element first gets a class or a style.
  styled: StyledElement | null;
  // What the native collection holds, in order, to change it in place.
  // (Inline collections hold Runs, which are not UIElements.)
  placed: object[];
  // The <property> children, by the property each fills: one that goes gives
  // its property back.
  properties: Map<string, WinuiElement>;
  // Whether the element had children of its own (not <property> elements) at
  // the last sync, so taking the last of them out still empties the slot.
  hasLooseChildren: boolean;
  // Whether the element waits for its component to link the control (see
  // link-hold.ts): until then its parent leaves it out.
  isAwaitingLink: boolean;
}

/** An element node of the WinUI renderer. */
export type WinuiElement = ElementNode<WinuiNative>;

/** An element that stands for a property of its parent. */
export type PropertyElement = WinuiElement & { name: typeof PROPERTY_TAG };

/** A node and the attribute value for it. */
export interface AttributeTarget {
  control: UIElement;
  name: string;
  value: NativeValue;
}

/** An element and the attribute value for it. */
export interface ElementAttributeTarget {
  element: WinuiElement;
  control: UIElement;
  value: NativeValue;
}

/** Text to convert for a property. */
export interface TextToConvert {
  text: string;
  property: string;
}

/** A control and the one that replaces it. */
export interface Replacement {
  previous: FrameworkElement;
  next: FrameworkElement;
}

/** Applies an attribute to a node. */
export type AttributeHandler = (target: AttributeTarget) => void;

/** Applies an attribute to an element. */
export type ElementAttributeHandler = (target: ElementAttributeTarget) => void;

/** Converts text to the type of a property. */
export type TextConverter = (conversion: TextToConvert) => NativeValue;

/** Fills a child slot of a control. */
export type ChildSlotHandler = (target: Omit<ElementAttributeTarget, "value">) => void;

/** Replaces a child in a slot of its parent. */
export type ParentSlotHandler = (placement: Replacement & { parent: object }) => void;

/**
 * What an app with Styles of its own makes of `class="..."`, before the
 * component's `<style>` rules see the same string.
 */
export type ClassHandler = (control: UIElement, value: string) => void;
