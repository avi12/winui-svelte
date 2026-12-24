import { setter } from "#src/css/translate/engine/property-kit.js";
import { parseDegrees } from "#src/css/parse/math/angles.js";
import type { Reader } from "#src/css/parse/syntax/reader.js";
import { parseLength, parseNumber, parsePercent } from "#src/css/parse/math/values.js";

const MAX_AXES = 3;
const NONE = "none";

/** Whether a transform property is switched off, which leaves WinUI's property at rest. */
function isNone(reader: Reader) {
  return reader.declaration.value.trim().toLowerCase() === NONE;
}

/** A scale factor: a number, or a percentage of the size (`150%`). */
export function parseFactor(token: string) {
  return parseNumber(token) ?? parsePercent(token);
}

/** `translate`: one to three lengths, as WinUI's Translation. */
export function translation(reader: Reader) {
  if (isNone(reader)) {
    return [];
  }

  const words = reader.words;
  const [first, second = "0", third = "0"] = words;
  const lengths = [first, second, third].map(word => (word === undefined ? null : parseLength(word)));
  const isValid = words.length >= 1 && words.length <= MAX_AXES && !lengths.includes(null);
  if (!isValid) {
    reader.expected("none, or one to three lengths");
    return [];
  }

  return [setter({
    property: "Translation",
    value: lengths.join(",")
  })];
}

/** `scale`: one to three factors or percentages, as WinUI's Scale. */
export function scaling(reader: Reader) {
  if (isNone(reader)) {
    return [];
  }

  const [first, second = first, third = "1"] = reader.words;
  const factors = [first, second, third].map(word => (word === undefined ? null : parseFactor(word)));
  const isUnreadable = factors.includes(null) || reader.words.length > MAX_AXES;
  if (isUnreadable) {
    reader.expected("none, or one to three numbers or percentages");
    return [];
  }

  return [setter({
    property: "Scale",
    value: factors.join(",")
  })];
}

/** `rotate`: an angle in deg, as WinUI's Rotation. */
export function rotation(reader: Reader) {
  if (isNone(reader)) {
    return [];
  }

  const word = reader.single() ?? "";
  const degrees = parseDegrees(word);
  const isDegreesMissing = degrees === null;
  if (isDegreesMissing) {
    reader.expectedToken({
      what: "none or an angle in deg",
      token: word
    });
    return [];
  }

  return [setter({
    property: "Rotation",
    value: String(degrees)
  })];
}
