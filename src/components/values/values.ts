import type { ColorInput, ColorText, CornerRadiusInput, NumbersInput, PointListInput, ThicknessInput } from "./value-types.ts";
import { ColorKeyword, GridUnit } from "./value-types.ts";
import type { NativeValue } from "#src/winrt/native-value.js";
import { FONT_WEIGHTS } from "#src/css/translate/text/text-properties.js";
import { PRESENTATION_NAMESPACE } from "#src/css/translate/engine/cascade.js";
import type { ResourceRecordInput } from "#src/components/elements/resource-record.js";
import { FluentGlyph } from "#src/components/fluent-glyph.js";
import type { FluentGlyphName } from "#src/components/fluent-glyph.js";

export { type ColorInput, ColorKeyword, type ColorText, type CornerRadiusInput, type DateInput, type DateTimeValue, type DurationInput, type FontWeightInput, GridUnit, type HexColor, type KeyTimeInput, type MatrixInput, type NumbersInput, type ObjectInput, type ObjectReferenceInput, type PointInput, type PointListInput, type RectInput, type RepeatBehaviorInput, type SizeInput, type ThicknessInput, type TimeSpanInput, type TimeSpanValue, type Vector3Input, type Vector3Value } from "./value-types.ts";
export { dateTicks, DurationKind, durationParts, RepeatKind, repeatParts, ticksDate, ticksMilliseconds, timeSpanTicks } from "./time-values.ts";

const CSS_SEPARATOR = /\s+/u;

const LIST_SEPARATOR = ",";

const SPACE = " ";

const PIXEL_SUFFIX = "px";

const AUTO_KEYWORD = "Auto";

const STAR_SUFFIX = "*";

const MAX_CHANNEL = 255;

const HEX_RADIX = 16;

const SHORT_HEX_LENGTH = 3;

const ALPHA_HEX_LENGTH = 8;

const HEX_PAIR = /../gu;

const COLOR_PATTERN = /^#(?:[0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/iu;

const MAX_FONT_WEIGHT = 999;

const POINT_LENGTH = 2;

const SVG_EXTENSION = ".svg";

const SVG_DATA_PREFIX = "data:image/svg+xml";

const SVG_SNIFF_BYTES = 1024;

const SVG_ROOT = /<svg[\s>]/iu;

const URI_SUFFIX = /[?#].*$/u;

const XML_SPECIALS = /[&<>"]/gu;

const XML_ESCAPES = new Map([
  ["&", "&amp;"],
  ["<", "&lt;"],
  [">", "&gt;"],
  ["\"", "&quot;"]
]);

const SIDE_ORDER = {
  XAML: "xaml",
  CSS: "css"
} as const;

type SideOrder = (typeof SIDE_ORDER)[keyof typeof SIDE_ORDER];

function toPixels(text: string) {
  const trimmed = text.trim();
  const digits = trimmed.endsWith(PIXEL_SUFFIX) ? trimmed.slice(0, -PIXEL_SUFFIX.length) : trimmed;
  const value = Number(digits);
  const isLength = digits !== "" && !Number.isNaN(value);
  if (!isLength) {
    throw new TypeError(`"${text}" is not a length`);
  }

  return value;
}

// A list of 1 to 4 numbers as the four sides, in the order XAML writes them
// (left, top, right, bottom) or CSS does (top, right, bottom, left).
function sidesOf({ values, order }: {
  values: readonly number[];
  order: SideOrder;
}) {
  const [first = 0, second = first, third, fourth] = values;
  const isCssOrder = order === SIDE_ORDER.CSS;
  if (isCssOrder) {
    const top = first;
    const right = second;
    return [fourth ?? right, top, right, third ?? top] as const;
  }

  return [first, second, third ?? first, fourth ?? second] as const;
}

function valuesOf(text: string) {
  const isXaml = text.includes(LIST_SEPARATOR);
  const parts = isXaml ? text.split(LIST_SEPARATOR) : text.trim().split(CSS_SEPARATOR);
  return {
    values: parts.map(toPixels),
    order: isXaml ? SIDE_ORDER.XAML : SIDE_ORDER.CSS
  };
}

function uniformSides(size: number) {
  return [size, size, size, size] as const;
}

/** The four sides of a thickness input as [left, top, right, bottom]. */
export function thicknessSides(input: ThicknessInput) {
  const isNumber = typeof input === "number";
  if (isNumber) {
    return uniformSides(input);
  }

  const isText = typeof input === "string";
  if (isText) {
    return sidesOf(valuesOf(input));
  }

  const isThickness = "left" in input;
  if (isThickness) {
    return [input.left, input.top, input.right, input.bottom] as const;
  }

  return sidesOf({
    values: input,
    order: SIDE_ORDER.XAML
  });
}

/**
 * The four corners of a radius input as [topLeft, topRight, bottomRight,
 * bottomLeft].
 */
export function cornerSides(input: CornerRadiusInput) {
  const isNumber = typeof input === "number";
  if (isNumber) {
    return uniformSides(input);
  }

  const isText = typeof input === "string";
  if (isText) {
    return sidesOf({
      values: valuesOf(input).values,
      order: SIDE_ORDER.XAML
    });
  }

  const isCornerRadius = "topLeft" in input;
  if (isCornerRadius) {
    return [input.topLeft, input.topRight, input.bottomRight, input.bottomLeft] as const;
  }

  return sidesOf({
    values: input,
    order: SIDE_ORDER.XAML
  });
}

/** A grid length as XAML writes it: "Auto", "*", "2*", "120" or "120px". */
export type GridLengthText = "Auto" | "*" | `${number}*` | `${number}` | `${number}px`;

/** Pixels as a number, or "Auto", "*", "2*" or "120" as XAML writes them. */
export function gridLengthParts(input: number | string) {
  const isNumber = typeof input === "number";
  if (isNumber) {
    return {
      unit: GridUnit.PIXEL,
      value: input
    };
  }

  const text = input.trim();
  const isAuto = text === AUTO_KEYWORD;
  if (isAuto) {
    return {
      unit: GridUnit.AUTO,
      value: 1
    };
  }

  const isStar = text.endsWith(STAR_SUFFIX);
  if (isStar) {
    const weight = text.slice(0, -STAR_SUFFIX.length);
    const isUnweighted = weight === "";
    return {
      unit: GridUnit.STAR,
      value: isUnweighted ? 1 : toPixels(weight)
    };
  }

  return {
    unit: GridUnit.PIXEL,
    value: toPixels(text)
  };
}

const TRACK_SEPARATOR = ",";

const BOUND_SEPARATOR = ":";

function trackBound(text: string | undefined) {
  const isBounded = text !== undefined && text.trim() !== "";
  return isBounded ? toPixels(text) : null;
}

/**
 * A grid's tracks from "Auto,*,2*,120": each is a length (see `gridLengthParts`)
 * with an optional minimum and maximum in pixels after colons, "*:100" (at least
 * 100) or "Auto::300" (at most 300), which CSS's `minmax()` lowers to. Empty is
 * no tracks.
 */
export function trackListParts(text: string) {
  const isEmpty = text.trim() === "";
  if (isEmpty) {
    return [];
  }

  return text.split(TRACK_SEPARATOR).map(track => {
    const [length = "", min, max] = track.split(BOUND_SEPARATOR);
    return {
      length: length.trim(),
      min: trackBound(min),
      max: trackBound(max)
    };
  });
}

/**
 * The text of a color as WinUI's four channels, or null when it is not one
 * (a theme resource name is then looked up).
 */
export function parseColor(text: string) {
  const name = text.trim().toLowerCase();
  const isTransparent = name === ColorKeyword.TRANSPARENT;
  if (isTransparent) {
    return {
      a: 0,
      r: 0,
      g: 0,
      b: 0
    };
  }

  const isColor = COLOR_PATTERN.test(name);
  if (!isColor) {
    return null;
  }

  const digits = name.slice(1);
  const isShort = digits.length === SHORT_HEX_LENGTH;
  const expanded = isShort ? digits.split("").map(digit => `${digit}${digit}`).join("") : digits;
  const hasAlpha = expanded.length === ALPHA_HEX_LENGTH;
  const channels = [...expanded.matchAll(HEX_PAIR)].map(match => Number.parseInt(match[0], HEX_RADIX));
  const [alpha = MAX_CHANNEL, red = 0, green = 0, blue = 0] = hasAlpha ? channels : [MAX_CHANNEL, ...channels];
  return {
    a: alpha,
    r: red,
    g: green,
    b: blue
  };
}

/**
 * [Owner, "Property", value]: Owner's static Set<Property> is called with the
 * control and the value. A list of these sets several.
 */
export type AttachedEntry = readonly [owner: object, property: string, value: NativeValue];

/** One attached entry, or a list of them. */
export type AttachedInput = AttachedEntry | readonly AttachedEntry[];

function isEntry(input: AttachedInput): input is AttachedEntry {
  return typeof input[1] === "string";
}

/** An `attached` prop as a list of entries, whether it was written as one or several. */
export function attachedList(input: AttachedInput) {
  return isEntry(input) ? [input] : input;
}

/**
 * The weight a name (WinUI's FontWeights, in any case), a number or numeric
 * text stands for; throws a `RangeError` for any other.
 */
export function fontWeightNumber(input: number | string) {
  const wanted = `${input}`.toLowerCase();
  const named = FONT_WEIGHTS.find(({ name }) => name.toLowerCase() === wanted);
  const weight = named?.weight ?? Number(input);
  const isWeight = weight >= 1 && weight <= MAX_FONT_WEIGHT;
  if (!isWeight) {
    throw new RangeError(`${input} is no font weight`);
  }

  return weight;
}

// The numbers of a text separated by commas or spaces ("0,0 10,10", "4 2").
function numbersOfText(text: string) {
  return valuesOf(text.replaceAll(LIST_SEPARATOR, SPACE)).values;
}

/** A list of numbers input as an array. */
export function numberList(input: NumbersInput) {
  const isText = typeof input === "string";
  return isText ? numbersOfText(input) : input;
}

/** A point list input as points: text of coordinate pairs becomes [x, y] pairs. */
export function pointList(input: PointListInput) {
  const isText = typeof input === "string";
  if (!isText) {
    return input;
  }

  const numbers = numbersOfText(input);
  const isPairs = numbers.length % POINT_LENGTH === 0;
  if (!isPairs) {
    throw new TypeError(`${input} is not x, y pairs`);
  }

  const points: (readonly [number, number])[] = [];
  for (let iNumber = 0; iNumber < numbers.length; iNumber += POINT_LENGTH) {
    points.push([numbers[iNumber] ?? 0, numbers[iNumber + 1] ?? 0]);
  }

  return points;
}

/** Whether a URI names an SVG image: an SVG data URI, or a path ending in `.svg`. */
export function isSvgUri(uri: string) {
  const text = uri.trim().toLowerCase();
  const isData = text.startsWith(SVG_DATA_PREFIX);
  return isData || text.replace(URI_SUFFIX, "").endsWith(SVG_EXTENSION);
}

/** Whether image bytes are SVG text: an `<svg` element in the first kilobyte. */
export function isSvgBytes(bytes: Uint8Array) {
  const head = new TextDecoder().decode(bytes.subarray(0, SVG_SNIFF_BYTES));
  return SVG_ROOT.test(head);
}

/** The XAML of a Path with this mini-language data ("M0,0 L10,10"), for the reader that parses it into a geometry. */
export function pathMarkup(data: string) {
  const escaped = data.replace(XML_SPECIALS, character => XML_ESCAPES.get(character) ?? character);
  return `<Path xmlns="${PRESENTATION_NAMESPACE}" Data="${escaped}"/>`;
}

/** Whether text is a color a color prop takes (hex or a `ColorKeyword`), for text read from loose data. */
export function isColorText(text: string): text is ColorText {
  return parseColor(text) !== null;
}

/** A color prop as the bindings' `Color`; throws a `TypeError` for text that is not a color. */
export function colorOf(input: ColorInput) {
  const isColor = typeof input === "object";
  if (isColor) {
    return input;
  }

  const color = parseColor(input);
  const isParsed = color !== null;
  if (!isParsed) {
    throw new TypeError(`"${input}" is not a color (#rgb, #rrggbb or #aarrggbb)`);
  }

  return color;
}

/**
 * Whether a `resources` prop is a record of resources (a plain object) and
 * not a ResourceDictionary already, or anything else WinRT made.
 */
export function isResourceRecord(input: object): input is ResourceRecordInput {
  const prototype: unknown = Object.getPrototypeOf(input);
  return prototype === Object.prototype || prototype === null;
}

/**
 * An icon glyph as text: a number is a code point, a list of numbers the characters of those code points, a
 * name of Segoe Fluent Icons its icon, and any other text itself.
 */
export function glyphText(input: string | number | readonly number[]) {
  const isCodePoint = typeof input === "number";
  if (isCodePoint) {
    return String.fromCodePoint(input);
  }

  const isText = typeof input === "string";
  if (!isText) {
    return String.fromCodePoint(...input);
  }

  return isFluentGlyphName(input) ? String.fromCodePoint(FluentGlyph[input]) : input;
}

function isFluentGlyphName(text: string): text is FluentGlyphName {
  return Object.hasOwn(FluentGlyph, text);
}
