import { GridUnit } from "#src/renderer/tree/markup.js";
import type { DurationType, RepeatBehaviorType } from "#src/components/generated/bindings.js";
import type { FONT_WEIGHTS } from "#src/css/translate/text/text-properties.js";

// The plain values a component's props take, and how each is read: pure, so
// they are tested without WinUI. convert.ts turns them into the bindings'.

/** The four sides of a thickness (margin, padding, border width), in pixels. */
export interface ThicknessValue {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/** The four corners of a corner radius, in pixels. */
export interface CornerRadiusValue {
  topLeft: number;
  topRight: number;
  bottomRight: number;
  bottomLeft: number;
}

/** A color as WinUI's four 0-255 channels. */
export interface ColorValue {
  a: number;
  r: number;
  g: number;
  b: number;
}

export { GridUnit };

/**
 * 8 for every side, [8, 4] for left-right and top-bottom, [left, top, right,
 * bottom] as XAML writes them, or a string: CSS order ("top right bottom
 * left", 1 to 4 values, `px` allowed) or, with commas, XAML's.
 */
export type ThicknessInput =
  | number
  | string
  | readonly [number, number]
  | readonly [number, number, number, number]
  | ThicknessValue;

/**
 * The same four-sided input for a corner radius, in the order XAML writes the
 * corners: top left, top right, bottom right, bottom left.
 */
export type CornerRadiusInput =
  | number
  | string
  | readonly [number, number]
  | readonly [number, number, number, number]
  | CornerRadiusValue;

/** The words a color prop takes besides hex text. */
export const ColorKeyword = {
  TRANSPARENT: "transparent"
} as const;

/** One of `ColorKeyword`'s values. */
export type ColorKeyword = (typeof ColorKeyword)[keyof typeof ColorKeyword];

/** Hex color text: "#rgb", "#rrggbb" or "#aarrggbb". */
export type HexColor = `#${string}`;

/** A color as text: hex, or a `ColorKeyword`. */
export type ColorText = HexColor | ColorKeyword;

/** A color as text, or WinUI's own value. */
export type ColorInput = ColorText | ColorValue;

/**
 * An object property such as a button's content: a string, number or boolean
 * (boxed first) or an object (a control, a WinRT value) as it is; null clears
 * it. WinUI types these Object, and they hold whatever the app puts there.
 */
export type ObjectInput = string | number | boolean | object | null;

/**
 * An object property that holds only a WinRT object (a collection, a template,
 * a scroll host), never a boxed value; null clears it.
 */
export type ObjectReferenceInput = object | null;

/** A length of time in WinRT's 100 ns ticks. */
export interface TimeSpanValue {
  duration: bigint;
}

/**
 * A length of time: a number of milliseconds, or text with its unit ("0.3s",
 * "300ms", "2m", "1h") or as a clock ("0:00:05", "00:00:00.3"; text without a
 * unit is milliseconds), or WinUI's own value.
 */
export type TimeSpanInput = number | string | TimeSpanValue;

/** A duration as WinUI stores it. */
export interface DurationValue {
  timeSpan: TimeSpanValue;
  type: DurationType;
}

/**
 * How long a timeline plays: a number of milliseconds, text such as "0.3s",
 * "auto" for the length of its content, "forever", or WinUI's own value.
 */
export type DurationInput = number | string | DurationValue;

/** The moment of a key frame as WinUI stores it. */
export interface KeyTimeValue {
  timeSpan: TimeSpanValue;
}

/** When a key frame is reached, from the start: a time span (see `TimeSpanInput`) or WinUI's own value. */
export type KeyTimeInput = number | string | KeyTimeValue;

/** A repeat behavior as WinUI stores it. */
export interface RepeatBehaviorValue {
  count: number;
  duration: TimeSpanValue;
  type: RepeatBehaviorType;
}

/**
 * How a timeline repeats: a number of times (3, or "3x"), a length of time
 * ("2s"), "forever", or WinUI's own value.
 */
export type RepeatBehaviorInput = number | string | RepeatBehaviorValue;

/** A font weight as WinUI stores it, 1 to 999. */
export interface FontWeightValue {
  weight: number;
}

/** The names WinUI's FontWeights gives the weights, in any case. */
export type FontWeightName = Uncapitalize<(typeof FONT_WEIGHTS)[number]["name"]>;

/** A weight by name ("bold") or number (700), or WinUI's own value. */
export type FontWeightInput = FontWeightName | number | FontWeightValue;

/** A point in device-independent pixels. */
export interface PointValue {
  x: number;
  y: number;
}

/** A point: [x, y], or {x, y}. */
export type PointInput = readonly [number, number] | PointValue;

/** A width and a height in device-independent pixels. */
export interface SizeValue {
  width: number;
  height: number;
}

/** A size: [width, height], or {width, height}. */
export type SizeInput = readonly [number, number] | SizeValue;

/** A rectangle in device-independent pixels. */
export interface RectValue {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** A rectangle: [x, y, width, height], or {x, y, width, height}. */
export type RectInput = readonly [number, number, number, number] | RectValue;

/** A 2D transform matrix as WinUI stores it. */
export interface MatrixValue {
  m11: number;
  m12: number;
  m21: number;
  m22: number;
  offsetX: number;
  offsetY: number;
}

/** A matrix: [m11, m12, m21, m22, offsetX, offsetY], or the object with those names. */
export type MatrixInput = readonly [number, number, number, number, number, number] | MatrixValue;

/** Three numbers: a scale, a translation, an axis. */
export interface Vector3Value {
  x: number;
  y: number;
  z: number;
}

/** A vector: [x, y, z], or {x, y, z}. */
export type Vector3Input = readonly [number, number, number] | Vector3Value;

/** A moment as WinUI stores it: 100 ns ticks since 1601-01-01 UTC. */
export interface DateTimeValue {
  universalTime: bigint;
}

/** A moment: a `Date`, milliseconds since 1970 UTC, an ISO 8601 string, or WinUI's own value. */
export type DateInput = Date | number | string | DateTimeValue;

/** A list of numbers: an array, or text separated by commas or spaces. */
export type NumbersInput = readonly number[] | string;

/** A list of points: an array of points, or text of coordinate pairs ("0,0 10,10 20,0"). */
export type PointListInput = readonly PointInput[] | string;
