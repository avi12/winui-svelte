import type { InputCapabilities } from "#src/devices/input/input-capabilities.js";

// Every media feature the library can answer, in one table: what it measures,
// how its value is written, where the answer comes from and which change of
// the environment can flip it. The query evaluator (query.ts), the CSS runtime
// and `matchMedia` all read this table, so a new feature is one row.

/** A size in px. */
export interface MediaSize {
  readonly width: number;
  readonly height: number;
}

/** How a window is shown: in its frame, over the whole display, or as a small always-on-top window. */
export const MediaPresentation = {
  windowed: "windowed",
  fullScreen: "fullScreen",
  compactOverlay: "compactOverlay"
} as const;

/** One of `MediaPresentation`'s values. */
export type MediaPresentation = (typeof MediaPresentation)[keyof typeof MediaPresentation];

/** Where a window stands among the others, as CSS's `display-state` names it. */
export const WindowDisplayState = {
  normal: "normal",
  minimized: "minimized",
  maximized: "maximized",
  fullscreen: "fullscreen"
} as const;

/** One of `WindowDisplayState`'s values. */
export type WindowDisplayState = (typeof WindowDisplayState)[keyof typeof WindowDisplayState];

/** The answers that a window's presenter gives: how it is shown, and whether its edges can be dragged. */
export interface WindowAnswers {
  presentation(): MediaPresentation;
  displayState(): WindowDisplayState;
  isResizable(): boolean;
}

/** The widest range of colors a display shows. */
export const ColorGamut = {
  srgb: "srgb",
  p3: "p3",
  rec2020: "rec2020"
} as const;

/** One of `ColorGamut`'s values. */
export type ColorGamut = (typeof ColorGamut)[keyof typeof ColorGamut];

/**
 * What the pointing devices present can do: the part of the input reader
 * (`readInputCapabilities`) that the `hover` and `pointer` features read.
 */
export type MediaDevices = Pick<InputCapabilities, "canHover" | "hasFinePointer" | "hasCoarsePointer">;

/**
 * Where the answers come from. Each member reads live; the real one is built
 * over Windows' settings (`media-store.ts`), a test stands in for it.
 */
export interface MediaInputs extends WindowAnswers {
  /** The window's client area, in px; null where it is not known. */
  viewport(): MediaSize | null;
  /** The monitor, in px; null where it is not known. */
  display(): MediaSize | null;
  /** Device pixels per CSS px (`RasterizationScale`). */
  scale(): number;
  isDark(): boolean;
  isHighContrast(): boolean;
  isAnimationEnabled(): boolean;
  isTransparencyEnabled(): boolean;
  devices(): MediaDevices;
  isHdr(): boolean;
  gamut(): ColorGamut;
  isMetered(): boolean;
}

/** What can change an answer: the store tells which of these happened. */
export type MediaChange =
  | "viewport"
  | "display"
  | "scale"
  | "settings"
  | "presentation"
  | "devices"
  | "dynamicRange"
  | "connection";

/**
 * The answers to every media feature and the way to hear that one may have
 * changed: what `matchMedia`, `mediaQuery` and the CSS runtime's `@media`
 * watcher are all built on.
 */
export interface MediaStore {
  readonly inputs: MediaInputs;
  /** Calls back when any of the changes happens; returns the way to stop. */
  subscribe(options: {
    changes: ReadonlySet<MediaChange>;
    callback: () => void;
  }): () => void;
}

/** How the value of a numeric feature is written. */
export const MediaUnit = {
  length: "length",
  resolution: "resolution",
  ratio: "ratio",
  number: "number"
} as const;

/** One of `MediaUnit`'s values. */
export type MediaUnit = (typeof MediaUnit)[keyof typeof MediaUnit];

/**
 * The answer of one feature: a number (px, dppx, a ratio or a count), a
 * keyword, several keywords (`any-pointer`), or null when unknown.
 */
export type FeatureAnswer = number | string | readonly string[] | null;

/** One row of the table. */
export interface MediaFeature {
  /** `range` takes `min-`, `max-` and comparisons; `discrete` a keyword. */
  readonly kind: FeatureKind;
  /** Of a range feature. */
  readonly unit?: MediaUnit;
  /**
   * Of an ordered discrete feature: a value holds when the answer is at least
   * as far along (`color-gamut: p3` holds on a rec2020 display).
   */
  readonly order?: readonly string[];
  /** The keyword that makes the feature false in a boolean query (`(forced-colors)`). */
  readonly falseKeyword?: string;
  read(inputs: MediaInputs): FeatureAnswer;
  readonly changes: readonly MediaChange[];
  /** Where the answer comes from, or why it is constant; the table in src/css/API.md is written from it. */
  readonly source: string;
}

/** Whether a media feature is compared as a range or matched by value. */
export const FeatureKind = {
  RANGE: "range",
  DISCRETE: "discrete"
} as const;

/** One of {@link FeatureKind}. */
export type FeatureKind = typeof FeatureKind[keyof typeof FeatureKind];
