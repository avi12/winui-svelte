import type { WriteSeam } from "#src/css/translate/engine/property-kit.js";
import type { Viewport } from "#src/css/parse/conditions/media.js";
import type { StyleChange } from "#src/css/runtime/part-style.js";
import type { NativeValue } from "#src/winrt/native-value.js";

/**
 * What the CSS runtime needs of WinUI. Nothing in the runtime imports WinUI:
 * it reaches the controls through this seam (`native.ts` is the one
 * implementation), so the logic runs under `node --test`.
 */
export interface CssNative extends WriteSeam {
  mergeIntoApplication(dictionary: object): void;
  lookupStyle(dictionary: object, key: string): object;
  /** Whether the application's resources (merged dictionaries included) hold `key`. */
  hasApplicationResource(key: string): boolean;
  /** Gives a control its Style, or a part of a text the values of it. */
  setStyle(change: StyleChange): void;
  /**
   * Writes a `LOCAL_PROPERTIES` property onto the control as its local value,
   * from its XAML text; returns what clears it, or null when the control has
   * no such property.
   */
  setLocal(input: {
    control: object;
    property: string;
    value: string;
  }): (() => void) | null;
  /** The size of the window content the control is in, in px; null while it is in none. */
  viewportOf(control: object): Viewport | null;
  /** Calls `handler` when that size changes (or the control gets into a window); null if it cannot be watched. */
  watchViewport(control: object, handler: () => void): (() => void) | null;
}

/**
 * The CSS runtime's handle on one element: it matches the stylesheets'
 * rules by type, classes and states (CSS's cascade), builds the WinUI Style
 * the result calls for, and keeps it in step as classes, states and the
 * sheets themselves change (hot reload).
 */
export interface StyledElement {
  /** The whole class attribute, on every change. */
  setClasses(classNames: string): void;
  /**
   * The whole style attribute, which Svelte keeps as one string whether it
   * was written as style="..." or as style:name={value}; null removes it.
   */
  setInlineStyle(cssText: string | null): void;
  dispose(): void;
}

/** What styling an element needs. */
export interface StyledElementInput {
  control: object;
  elementType: string;
  /** Writes the element's text again (the renderer's own sync of it), for a `text-transform` that came or went. */
  refreshText: () => void;
  /** Hears whether the style now sets the wrapping of the text, for a default the renderer gave it. */
  setWrappingStyled?: (isStyled: boolean) => void;
}

/** Reads a property of the styled element. */
export type ReadProperty = (property: string) => NativeValue;
