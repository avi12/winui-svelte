import { OUTPUT_WRITE, type PropertyGroup } from "#src/css/translate/engine/property-kit.js";
import {
  AXIS_SEPARATOR,
  DEFAULT_ORIGIN,
  ORIGIN_TARGET,
  pivotAbout,
  pivotRenderTransform,
  RENDER_ORIGIN_TARGET
} from "./transform-origin.ts";
import { isImplicitTransform } from "./implicit-transform.ts";
import { hasAnimatedTransform } from "./animated-transform.ts";
import type { Reader } from "#src/css/parse/syntax/reader.js";
import { parseLength, parsePercent } from "#src/css/parse/math/values.js";

const MEMBER = "transform-origin";
const PERCENT_SCALE = 100;
const PERCENT_DIGITS = 4;
const MAX_ORIGIN_WORDS = 3;

const Axis = {
  HORIZONTAL: "horizontal",
  VERTICAL: "vertical",
  BOTH: "both"
} as const;
type Axis = (typeof Axis)[keyof typeof Axis];

const KEYWORDS = new Map<string, {
  axis: Axis;
  percent: number;
}>([
  ["left", {
    axis: Axis.HORIZONTAL,
    percent: 0
  }],
  ["right", {
    axis: Axis.HORIZONTAL,
    percent: PERCENT_SCALE
  }],
  ["top", {
    axis: Axis.VERTICAL,
    percent: 0
  }],
  ["bottom", {
    axis: Axis.VERTICAL,
    percent: PERCENT_SCALE
  }],
  ["center", {
    axis: Axis.BOTH,
    percent: PERCENT_SCALE / 2
  }]
]);

function percentText(percent: number) {
  return `${Number(percent.toFixed(PERCENT_DIGITS))}%`;
}

// One coordinate: a percentage of the size ("25%") or pixels ("12px").
function coordinate(word: string) {
  const keyword = KEYWORDS.get(word.toLowerCase());
  const hasKeyword = keyword !== undefined;
  if (hasKeyword) {
    return percentText(keyword.percent);
  }

  const fraction = parsePercent(word);
  const isPercent = fraction !== null;
  if (isPercent) {
    return percentText(fraction * PERCENT_SCALE);
  }

  const pixels = parseLength(word);
  return pixels === null ? null : `${pixels}px`;
}

function axisOf(word: string) {
  return KEYWORDS.get(word.toLowerCase())?.axis ?? Axis.BOTH;
}

// CSS lets keywords come in either order: "top left" is "left top".
function inCssOrder([first, second]: [string, string]) {
  const isSwapped = axisOf(first) === Axis.VERTICAL || axisOf(second) === Axis.HORIZONTAL;
  return isSwapped ? [second, first] as const : [first, second] as const;
}

// A single keyword names one axis and leaves the other centred.
function withCentre(word: string) {
  const axis = axisOf(word);
  return axis === Axis.VERTICAL ? ["center", word] as const : [word, "center"] as const;
}

/**
 * One or two positions (keywords, percentages, px) as the `x,y` text the
 * runtime resolves against the element's size, or null where they are none.
 * Each coordinate is `N%` or `Npx`.
 */
export function parsePosition([first = "", second]: readonly string[]) {
  const pair = second === undefined ? withCentre(first) : inCssOrder([first, second]);
  const horizontal = coordinate(pair[0]);
  const vertical = coordinate(pair[1]);
  const isMisplaced = axisOf(pair[0]) === Axis.VERTICAL || axisOf(pair[1]) === Axis.HORIZONTAL;
  const isInvalid = horizontal === null || vertical === null || isMisplaced;
  return isInvalid ? null : `${horizontal}${AXIS_SEPARATOR}${vertical}`;
}

/** `transform-origin`: one or two positions and a depth in px, as the text of the `origin` write; null after an error. */
export function parseTransformOrigin(reader: Reader) {
  const words = reader.words;
  const isCountValid = words.length >= 1 && words.length <= MAX_ORIGIN_WORDS;
  if (!isCountValid) {
    return reader.expected("one or two positions (left, center, 25%, 12px...) and a depth in px");
  }

  const [first = "", second = "center", depth] = words;
  const position = parsePosition(words.length === 1 ? words : [first, second]);
  const isPositionMissing = position === null;
  if (isPositionMissing) {
    return reader.expected("positions such as left, center, 25% or 12px (a horizontal one, then a vertical one)");
  }

  const isFlat = depth === undefined;
  if (isFlat) {
    return position;
  }

  const pixels = parseLength(depth);
  return pixels === null ? reader.expectedToken({
    what: "a depth in px",
    token: depth
  }) : `${position}${AXIS_SEPARATOR}${pixels}`;
}

/**
 * The group of `transform-origin`, written for the runtime as the `origin` write
 * (CenterPoint), or the `render-origin` write where a `transform` is in use.
 */
export function transformOriginProperty() {
  return {
    members: [MEMBER],
    lower(input) {
      // The animation pivots the transform it drives
      if (hasAnimatedTransform(input)) {
        return [];
      }

      const value = parseTransformOrigin(input.reading(MEMBER));
      const isRenderTransform = input.computed.has("transform") && !input.computed.has("scale") && !input.computed.has("rotate") && !isImplicitTransform(input);
      return value === null ? [] : [{
        kind: OUTPUT_WRITE,
        target: isRenderTransform ? RENDER_ORIGIN_TARGET : ORIGIN_TARGET,
        value
      } as const];
    },
    writes: {
      [ORIGIN_TARGET]: pivotAbout,
      [RENDER_ORIGIN_TARGET]: pivotRenderTransform
    }
  } satisfies PropertyGroup;
}

/**
 * What WinUI's Scale and Rotation need that CSS does not say: they pivot about
 * CenterPoint, which is 0,0 (the top-left corner) until set, where CSS pivots at
 * the centre. An element that scales or rotates gets the centre, unless it names
 * a `transform-origin` (which its own group writes). The runtime resolves the
 * origin against the element's size.
 */
export function defaultOriginProperty() {
  return {
    members: ["scale", "rotate"],
    lower(input) {
      const hasOrigin = input.computed.has(MEMBER);
      return hasOrigin ? [] : [{
        kind: OUTPUT_WRITE,
        target: ORIGIN_TARGET,
        value: DEFAULT_ORIGIN
      } as const];
    }
  } satisfies PropertyGroup;
}
