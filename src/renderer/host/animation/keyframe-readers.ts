import { compose, MAX_AXES, PoseField } from "./pose.ts";
import { parseLength, parseNumber, parsePercent, splitCommas, splitWords } from "#src/css/parse/math/values.js";
import type { Pose, PoseValue } from "./pose.ts";
import { parseDegrees } from "#src/css/parse/math/angles.js";

const FUNCTION_PATTERN = /([a-z0-9]+)\(([^)]*)\)/giu;

const NO_TRANSFORM = "none";

const MAX_ORIGIN_WORDS = 2;

// Every text read by the parser, or null when one is not a value of it.
function parseAll<Value>({ texts, parse }: {
  texts: string[];
  parse: (text: string) => Value | null;
}) {
  const values: Value[] = [];
  for (const text of texts) {
    const value = parse(text);
    const isUnreadable = value === null;
    if (isUnreadable) {
      return null;
    }

    values.push(value);
  }

  return values;
}

function translationOf(texts: string[]) {
  const isCountValid = texts.length >= 1 && texts.length <= MAX_AXES;
  const lengths = isCountValid ? parseAll({
    texts,
    parse: parseLength
  }) : null;
  const isLengthsMissing = lengths === null;
  if (isLengthsMissing) {
    return null;
  }

  const [x = 0, y = 0, depth = 0] = lengths;
  return {
    translation: {
      x,
      y,
      z: depth
    }
  } satisfies Pose;
}

function scaleOf(texts: string[]) {
  const isCountValid = texts.length >= 1 && texts.length <= MAX_AXES;
  const factors = isCountValid ? parseAll({
    texts,
    parse: parseNumber
  }) : null;
  const isFactorsMissing = factors === null;
  if (isFactorsMissing) {
    return null;
  }

  const [x = 1, y = x, depth = 1] = factors;
  return {
    scale: {
      x,
      y,
      z: depth
    }
  } satisfies Pose;
}

function axisOf({ texts, axis, parse }: {
  texts: string[];
  axis: "x" | "y";
  parse: (texts: string[]) => Pose | null;
}) {
  const isSingle = texts.length === 1;
  if (!isSingle) {
    return null;
  }

  const [text = ""] = texts;
  return parse(axis === "x" ? [text, "0"] : ["0", text]);
}

function rotationOf(texts: string[]) {
  const [text = ""] = texts;
  const degrees = texts.length === 1 ? parseDegrees(text) : null;
  return degrees === null ? null : { rotation: degrees } satisfies Pose;
}

function scaleAxisOf({ texts, axis }: {
  texts: string[];
  axis: "x" | "y";
}) {
  const [text = ""] = texts;
  const isSingle = texts.length === 1;
  const factor = isSingle ? parseNumber(text) : null;
  const isFactorMissing = factor === null;
  if (isFactorMissing) {
    return null;
  }

  return scaleOf(axis === "x" ? [text, "1"] : ["1", text]);
}

// By the function's lower-cased name, from its arguments.
const transformFunctions = new Map<string, (texts: string[]) => Pose | null>([
  ["translate", translationOf],
  ["translate3d", translationOf],
  ["translatex", texts => axisOf({
    texts,
    axis: "x",
    parse: translationOf
  })],
  ["translatey", texts => axisOf({
    texts,
    axis: "y",
    parse: translationOf
  })],
  ["scale", scaleOf],
  ["scalex", texts => scaleAxisOf({
    texts,
    axis: "x"
  })],
  ["scaley", texts => scaleAxisOf({
    texts,
    axis: "y"
  })],
  ["rotate", rotationOf],
  ["rotatez", rotationOf]
]);

function transformOf(text: string) {
  const isNone = text.trim() === NO_TRANSFORM;
  if (isNone) {
    return {};
  }

  const leftover = text.replace(FUNCTION_PATTERN, "").trim();
  const isOnlyFunctions = leftover === "";
  if (!isOnlyFunctions) {
    return null;
  }

  const pose: Pose = {};
  for (const [, name = "", argument = ""] of text.matchAll(FUNCTION_PATTERN)) {
    const next = transformFunctions.get(name.toLowerCase())?.(splitCommas(argument));
    const isUnreadable = next == null;
    if (isUnreadable) {
      return null;
    }

    compose({
      pose,
      next
    });
  }

  return pose;
}

function opacityOf(text: string) {
  const amount = parseNumber(text) ?? parsePercent(text);
  const isAmountMissing = amount === null;
  return isAmountMissing ? null : { opacity: Math.min(Math.max(amount, 0), 1) } satisfies Pose;
}

// A length, or a bare number as the transitions write one (dash lengths).
function lengthOf(text: string) {
  return parseLength(text) ?? parseNumber(text);
}

// A pose with one field, or null for a value that did not read.
function fieldOf({ field, value }: {
  field: PoseField;
  value: PoseValue | null;
}) {
  const isUnreadable = value === null;
  return isUnreadable ? null : { [field]: value } satisfies Pose;
}

function lengthReader(field: PoseField) {
  return (text: string) => fieldOf({
    field,
    value: lengthOf(text)
  });
}

// A size, a padding or a border cannot be negative; a margin can.
function extentReader(field: PoseField) {
  return (text: string) => {
    const length = lengthOf(text);
    return fieldOf({
      field,
      value: length === null ? null : Math.max(length, 0)
    });
  };
}

function dashOf(text: string) {
  const lengths = parseAll({
    texts: splitWords(text),
    parse: lengthOf
  });
  const [on, off = on] = lengths ?? [];
  const isReadable = on !== undefined && off !== undefined;
  return isReadable ? {
    strokeDash: {
      x: on,
      y: off,
      z: 0
    }
  } satisfies Pose : null;
}

const BLUR_FUNCTION = /^blur\((.*)\)$/iu;

// `filter: blur(4px)` (what Svelte's blur writes) or `none`: the standard deviation of the blur, in pixels.
function blurOf(text: string) {
  const word = text.trim().toLowerCase();
  const isNone = word === NO_TRANSFORM;
  if (isNone) {
    return { blur: 0 } satisfies Pose;
  }

  const radius = parseLength(BLUR_FUNCTION.exec(word)?.[1]?.trim() ?? "");
  const isRadius = radius !== null && radius >= 0;
  return isRadius ? { blur: radius } satisfies Pose : null;
}

const ORIGIN_CENTER = 0.5;

const ORIGIN_KEYWORDS = new Map([
  ["left", 0],
  ["top", 0],
  ["center", ORIGIN_CENTER],
  ["right", 1],
  ["bottom", 1]
]);

const VERTICAL_KEYWORDS = new Set(["top", "bottom"]);

const HORIZONTAL_KEYWORDS = new Set(["left", "right"]);

function originFraction(word: string) {
  return ORIGIN_KEYWORDS.get(word) ?? parsePercent(word) ?? parseNumber(word);
}

// `top left`, `0 0`, `50% 50%`: fractions of the element's size (a length in
// pixels has no meaning without it, so it is not read).
function originOf(text: string) {
  const words = splitWords(text.toLowerCase());
  const [first = "center", second = "center"] = words;
  const isSwapped = VERTICAL_KEYWORDS.has(first) || HORIZONTAL_KEYWORDS.has(second);
  const x = originFraction(isSwapped ? second : first);
  const y = originFraction(isSwapped ? first : second);
  const isReadable = x !== null && y !== null && words.length <= MAX_ORIGIN_WORDS;
  return isReadable ? {
    origin: {
      x,
      y,
      z: 0
    }
  } satisfies Pose : null;
}

// By the property's camelCase name, from its value.
export const propertyReaders = new Map<string, (text: string) => Pose | null>([
  ["opacity", opacityOf],
  ["transform", transformOf],
  ["translate", text => translationOf(splitWords(text))],
  ["scale", text => scaleOf(splitWords(text))],
  ["rotate", text => rotationOf(splitWords(text))],
  ["transformOrigin", originOf],
  ["filter", blurOf],
  ["strokeDasharray", dashOf],
  ["strokeDashoffset", lengthReader(PoseField.STROKE_DASH_OFFSET)],
  ["width", extentReader(PoseField.WIDTH)],
  ["height", extentReader(PoseField.HEIGHT)],
  ["marginLeft", lengthReader(PoseField.MARGIN_LEFT)],
  ["marginTop", lengthReader(PoseField.MARGIN_TOP)],
  ["marginRight", lengthReader(PoseField.MARGIN_RIGHT)],
  ["marginBottom", lengthReader(PoseField.MARGIN_BOTTOM)],
  ["paddingLeft", extentReader(PoseField.PADDING_LEFT)],
  ["paddingTop", extentReader(PoseField.PADDING_TOP)],
  ["paddingRight", extentReader(PoseField.PADDING_RIGHT)],
  ["paddingBottom", extentReader(PoseField.PADDING_BOTTOM)],
  ["borderLeftWidth", extentReader(PoseField.BORDER_LEFT)],
  ["borderTopWidth", extentReader(PoseField.BORDER_TOP)],
  ["borderRightWidth", extentReader(PoseField.BORDER_RIGHT)],
  ["borderBottomWidth", extentReader(PoseField.BORDER_BOTTOM)]
]);
