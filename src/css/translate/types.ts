import type { RangeName } from "#src/css/parse/conditions/scroll-timeline.js";
import type { MediaCondition } from "#src/css/parse/conditions/media.js";
import type { ControlState } from "#src/css/parse/selectors/parts/control-state.js";

/**
 * The words every part of the CSS translation shares. Nothing here imports
 * WinUI: the translation runs in Node at build time and in tests.
 */

/** A 1-based line and column in a source file. */
export interface SourcePosition {
  line: number;
  column: number;
}

/** The severity that fails the build. */
export const SEVERITY_ERROR = "error" as const;
/** The severity that is only reported. */
export const SEVERITY_WARNING = "warning" as const;

/** How bad a problem is: an error fails the build, a warning does not. */
export type Severity = typeof SEVERITY_ERROR | typeof SEVERITY_WARNING;

/** A problem found while translating a stylesheet. */
export interface Diagnostic {
  severity: Severity;
  message: string;
  file: string;
  at: SourcePosition;
}

/** One `property: value` pair of a rule or a `style` attribute. */
export interface Declaration {
  /** Lower case; a custom property keeps its `--` prefix. */
  property: string;
  value: string;
  isImportant: boolean;
  at: SourcePosition;
  /**
   * For a value that is a `var(--name)`: the WinUI resource key it resolved
   * to at build time, spelled exactly as WinUI spells it.
   */
  resource?: string;
}

/**
 * The states WinUI's controls report through events. Each is a flag the
 * runtime keeps per element and matches against a rule's `state`.
 */
export const PseudoState = {
  HOVER: "hover",
  ACTIVE: "active",
  FOCUS: "focus",
  FOCUS_VISIBLE: "focus-visible",
  FOCUS_WITHIN: "focus-within",
  DISABLED: "disabled",
  CHECKED: "checked"
} as const;

/** One of the states in `PseudoState`, or one the opt-in `states` module tells. */
export type PseudoState = (typeof PseudoState)[keyof typeof PseudoState] | ControlState;

/**
 * The color schemes a custom property can be declared for. Each is the key of a
 * theme dictionary, which is where WinUI looks a ThemeResource up.
 */
export const ColorScheme = {
  DEFAULT: "Default",
  LIGHT: "Light",
  DARK: "Dark",
  HIGH_CONTRAST: "HighContrast"
} as const;

/** One of the schemes in `ColorScheme`. */
export type ColorScheme = (typeof ColorScheme)[keyof typeof ColorScheme];

/** One resource a custom property defines, as the XAML element that goes in a theme dictionary. */
export interface ResourceEntry {
  scheme: ColorScheme;
  /** The resource key; a later entry of the same scheme and key replaces an earlier one. */
  key: string;
  xaml: string;
}

/**
 * One compound selector with its declarations. A selector list is several
 * rules; a rule is data, so a sheet is JSON.
 */
export interface Rule {
  /** "text-block", or null when the selector names no element type. */
  elementType: string | null;
  classes: string[];
  /** Classes the element must not have (`:not(.busy)`); absent for none. */
  notClasses?: string[];
  /** The place of the `@layer` the rule is in, from the weakest; absent outside every layer, which beats them all. */
  layer?: number;
  /** Set for a rule in `@starting-style`: it styles the element only until it is loaded (an entrance starts there). */
  startingStyle?: true;
  state: PseudoState | null;
  /** The states that must hold besides `state` (`:hover:focus`); absent for none. */
  moreStates?: PseudoState[];
  /** The states that must not hold (`:not(:hover)`); absent for none. */
  notStates?: PseudoState[];
  /** Ids, then classes and pseudo-classes, then types, as one number that sorts as in CSS (`:where()` is 0). */
  specificity: number;
  /** Source order across the whole sheet. */
  order: number;
  declarations: Declaration[];
  /** What must hold for the rule to apply (an `@media` or an `@container` around it); absent for always. */
  media?: MediaCondition;
  /** The custom properties of the rule that `@container style(...)` reads, with their values; absent for none. */
  customs?: Readonly<Record<string, string>>;
  /**
   * A XAML ResourceDictionary of the custom properties declared in this rule,
   * or null: resources set on each element the rule matches (and so seen by the
   * element's children), where `:root` sets them for the whole app.
   */
  resourcesXaml: string | null;
}

/** One keyframe of an `@keyframes` rule: the declarations that hold at `offset`. */
export interface KeyframeStep {
  /** From 0 (`from`) to 1 (`to`). */
  offset: number;
  /** The named part of a view timeline the offset is in (`entry 25%`); absent for the whole animation. */
  range?: RangeName;
  declarations: Declaration[];
}

/** An `@keyframes` rule as data: global to the app, like CSS's, whatever sheet declares it. */
export interface Keyframes {
  name: string;
  /** In offset order. */
  steps: KeyframeStep[];
}

/** A component's stylesheet as data. */
export interface StyleSheetData {
  /** The component's file: registering the same id again replaces the sheet. */
  id: string;
  rules: Rule[];
  /** The sheet's `@keyframes`, which any element's `animation-name` may name. */
  keyframes: Keyframes[];
  /** A XAML ResourceDictionary of the sheet's `:root` custom properties, or null. */
  resourcesXaml: string | null;
  /** The cascade layers it knows, in the order they are named; absent for none. A rule's `layer` is its place among them. */
  layers?: readonly string[];
}

/** An `@font-face` of a style sheet: the family name inside the font file, and the file as the sheet wrote it. */
export interface FontFaceRule {
  family: string;
  source: string;
  /** Set for a WOFF or a WOFF2 file, which holds the font packed. */
  isPacked?: true;
}

/** What translating a component's CSS produced. */
export interface Translation {
  sheet: StyleSheetData;
  diagnostics: Diagnostic[];
  /** The sheet's `@font-face` rules, registered when the sheet's module loads. */
  fontFaces: FontFaceRule[];
}
