import { parseDegrees } from "#src/css/parse/math/angles.js";
import { parseLength, parseNumber, splitCommas } from "#src/css/parse/math/values.js";
import type { Reader } from "#src/css/parse/syntax/reader.js";

/** A function of a `transform` list: its name and what is between its parentheses. */
export const FUNCTION = /^([a-z][a-z0-9]*)\((.*)\)$/isu;
const MATRIX_VALUES = 6;

/** One function CSS allows in a `transform` list, and the WinUI transform it becomes. */
interface FunctionSpec {
  /** How many arguments it takes. */
  min: number;
  max: number;
  /** Reads one argument; null when it is not the kind this function takes. */
  parse(token: string): number | null;
  /** The kind of argument, for the message about one it cannot read. */
  what: string;
  xaml(values: number[]): string;
}

const LENGTH = {
  parse: parseLength,
  what: "a length in px"
};
const NUMBER = {
  parse: parseNumber,
  what: "a number"
};
const ANGLE = {
  parse: parseDegrees,
  what: "an angle in deg"
};

// Lengths and numbers default as CSS does: a missing second translation is 0,
// a missing second scale is the first.
const FUNCTIONS = new Map<string, FunctionSpec>([
  ["translate", {
    ...LENGTH,
    min: 1,
    max: 2,
    xaml: ([x = 0, y = 0]) => `<TranslateTransform X="${x}" Y="${y}"/>`
  }],
  ["translatex", {
    ...LENGTH,
    min: 1,
    max: 1,
    xaml: ([x = 0]) => `<TranslateTransform X="${x}"/>`
  }],
  ["translatey", {
    ...LENGTH,
    min: 1,
    max: 1,
    xaml: ([y = 0]) => `<TranslateTransform Y="${y}"/>`
  }],
  ["scale", {
    ...NUMBER,
    min: 1,
    max: 2,
    xaml: ([x = 1, y = x]) => `<ScaleTransform ScaleX="${x}" ScaleY="${y}"/>`
  }],
  ["scalex", {
    ...NUMBER,
    min: 1,
    max: 1,
    xaml: ([x = 1]) => `<ScaleTransform ScaleX="${x}"/>`
  }],
  ["scaley", {
    ...NUMBER,
    min: 1,
    max: 1,
    xaml: ([y = 1]) => `<ScaleTransform ScaleY="${y}"/>`
  }],
  ["rotate", {
    ...ANGLE,
    min: 1,
    max: 1,
    xaml: ([angle = 0]) => `<RotateTransform Angle="${angle}"/>`
  }],
  ["rotatez", {
    ...ANGLE,
    min: 1,
    max: 1,
    xaml: ([angle = 0]) => `<RotateTransform Angle="${angle}"/>`
  }],
  ["skew", {
    ...ANGLE,
    min: 1,
    max: 2,
    xaml: ([x = 0, y = 0]) => `<SkewTransform AngleX="${x}" AngleY="${y}"/>`
  }],
  ["skewx", {
    ...ANGLE,
    min: 1,
    max: 1,
    xaml: ([x = 0]) => `<SkewTransform AngleX="${x}"/>`
  }],
  ["skewy", {
    ...ANGLE,
    min: 1,
    max: 1,
    xaml: ([y = 0]) => `<SkewTransform AngleY="${y}"/>`
  }],
  // CSS's matrix(a, b, c, d, e, f) is WinUI's Matrix, in the same order.
  ["matrix", {
    ...NUMBER,
    min: MATRIX_VALUES,
    max: MATRIX_VALUES,
    xaml: values => `<MatrixTransform Matrix="${values.join(",")}"/>`
  }]
]);

const THREE_DIMENSIONAL = new Set([
  "translatez",
  "translate3d",
  "scalez",
  "scale3d",
  "rotatex",
  "rotatey",
  "rotate3d",
  "perspective",
  "matrix3d"
]);

function parseArguments({ spec, name, args, reader }: {
  spec: FunctionSpec;
  name: string;
  args: string[];
  reader: Reader;
}) {
  const isCountValid = args.length >= spec.min && args.length <= spec.max;
  if (!isCountValid) {
    return reader.error(`transform: ${name}() takes ${spec.min === spec.max ? spec.min : `${spec.min} or ${spec.max}`} argument(s), found ${args.length}`);
  }

  const values = args.map(spec.parse);
  const badIndex = values.indexOf(null);
  const isBadFound = badIndex !== -1;
  if (isBadFound) {
    return reader.error(`transform: ${name}() expected ${spec.what}, found "${args[badIndex]}"`);
  }

  return spec.xaml(values.filter(value => value !== null));
}

/** One function of the list as the XAML of its WinUI transform, or null after an error. */
export function parseFunction({ word, reader }: {
  word: string;
  reader: Reader;
}) {
  const match = FUNCTION.exec(word);
  const name = (match?.[1] ?? "").toLowerCase();
  const spec = FUNCTIONS.get(name);
  const isSpecMissing = spec === undefined || match === null;
  if (isSpecMissing) {
    const why = THREE_DIMENSIONAL.has(name)
      ? "a 3D transform is read from a component's <style> block, which opts the window into its parser; a style attribute alone cannot"
      : "WinUI has no such transform";
    return reader.error(`transform: ${word} has no WinUI meaning (${why}; use translate(), scale(), rotate(), skew() or matrix())`);
  }

  return parseArguments({
    spec,
    name,
    args: splitCommas(match[2] ?? "").map(argument => argument.trim()),
    reader
  });
}

/**
 * The XAML of a RenderTransform for a CSS function list. CSS applies the list
 * right to left (the last function acts on the element first) and a
 * TransformGroup left to right, so the group holds them reversed.
 */
export function transformXaml(transforms: string[]) {
  const [only] = transforms;
  const isSingle = transforms.length === 1 && only !== undefined;
  if (isSingle) {
    return only;
  }

  return `<TransformGroup>${transforms.toReversed().join("")}</TransformGroup>`;
}
