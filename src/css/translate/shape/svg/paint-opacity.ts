import { type GroupInput, OUTPUT_CONTENT, setter } from "#src/css/translate/engine/property-kit.js";
import { parseNumber, parseVariable } from "#src/css/parse/math/values.js";
import { Reader } from "#src/css/parse/syntax/reader.js";

// `fill` and `stroke` with their opacity: a WinUI shape has one brush for each,
// so `fill-opacity` and `stroke-opacity` go into the brush's color.

/** The opacity of `fill` alone. */
export const FILL_OPACITY = "fill-opacity";
/** The opacity of `stroke` alone. */
export const STROKE_OPACITY = "stroke-opacity";

const NONE = "none";
const NO_BRUSH = "{x:Null}";
const BYTE_MAX = 255;
const HEX_RADIX = 16;
const ALPHA_START = 1;
const ALPHA_END = 3;
const ARGB_LENGTH = 9;
const BRUSH_KEY = /Brush$/u;

/** A XAML color (`#RRGGBB` or `#AARRGGBB`) with its alpha multiplied by `opacity`. */
function fadedColor({ color, opacity }: {
  color: string;
  opacity: number;
}) {
  const hasAlpha = color.length === ARGB_LENGTH;
  const alpha = hasAlpha ? Number.parseInt(color.slice(ALPHA_START, ALPHA_END), HEX_RADIX) : BYTE_MAX;
  const digits = color.slice(hasAlpha ? ALPHA_END : ALPHA_START);
  const faded = Math.round(alpha * opacity).toString(HEX_RADIX).padStart(2, "0").toUpperCase();
  return `#${faded}${digits}`;
}

function opacityOf({ input, member }: {
  input: GroupInput;
  member: string;
}) {
  const reader = input.readers.get(member);
  const word = reader?.single();
  const isUnset = reader === undefined || word === undefined || word === null;
  if (isUnset) {
    return null;
  }

  const amount = parseNumber(word);
  const isInRange = amount !== null && amount >= 0 && amount <= 1;
  return isInRange ? amount : reader.expected("a number from 0 to 1");
}

// A `var()` names a color of the theme, which a brush of its own can fade.
function fadedVariable({ reader, word, opacity, property }: {
  reader: Reader;
  word: string;
  opacity: number;
  property: string;
}) {
  const isResolvedAsBrush = BRUSH_KEY.test(reader.declaration.resource ?? "");
  const isFromAnotherRule = isResolvedAsBrush && reader.options.explainUnsupported === undefined;
  if (isFromAnotherRule) {
    reader.warn(`${reader.declaration.property}: a var() keeps its own opacity unless ${reader.declaration.property}-opacity is in the same rule`);
    return null;
  }

  const name = parseVariable(word)?.name ?? word;
  const resolution = reader.options.resolveVariable({
    declaration: reader.declaration,
    name,
    kind: "Color"
  });
  if (!resolution.isFound) {
    reader.error(`${reader.declaration.property}-opacity: ${name} is no color a brush can fade; write the color itself, or a custom property that holds one`);
    return null;
  }

  return [{
    kind: OUTPUT_CONTENT,
    property,
    xaml: `<SolidColorBrush Color="{ThemeResource ${resolution.key}}" Opacity="${opacity}"/>`
  } as const];
}

/** The brush of `fill` or `stroke`, faded by its opacity; `none` is no brush. */
export function paint({ input, member, opacityMember, property }: {
  input: GroupInput;
  member: "fill" | "stroke";
  opacityMember: string;
  property: string;
}) {
  const opacity = opacityOf({
    input,
    member: opacityMember
  });
  const declaration = input.computed.get(member);
  const isPaintMissing = declaration === undefined;
  if (isPaintMissing) {
    if (opacity !== null) {
      input.readers.get(opacityMember)?.warn(`${opacityMember}: it fades the color ${member} gives in CSS, and none is written here`);
    }

    return [];
  }

  const reader = new Reader(declaration, input.options);
  const written = reader.single();
  const isWordMissing = written === null;
  if (isWordMissing) {
    return [];
  }

  // As in SVG, a shape without a paint is not hit there, where a transparent one is
  const isNone = written.toLowerCase() === NONE;
  if (isNone) {
    return [setter({
      property,
      value: NO_BRUSH
    })];
  }

  const isVariable = written.toLowerCase().startsWith("var(");
  const isFaded = opacity !== null && opacity < 1;
  const faded = isFaded && isVariable ? fadedVariable({
    reader,
    word: written,
    opacity,
    property
  }) : null;
  const hasFaded = faded !== null || reader.hasFailed;
  if (hasFaded) {
    return faded ?? [];
  }

  const brush = reader.brush(written);
  const isRefused = brush === null;
  if (isRefused) {
    return [];
  }

  return [setter({
    property,
    value: isFaded && !isVariable ? fadedColor({
      color: brush,
      opacity
    }) : brush
  })];
}
