import { type GroupInput, OUTPUT_CONTENT, type PropertyGroup } from "#src/css/translate/engine/property-kit.js";
import { GradientSpecKind } from "#src/css/parse/gradient/shared.js";
import { gradientXaml } from "#src/css/parse/gradient/xaml.js";
import { parseGradient } from "#src/css/parse/paint/gradients.js";
import { parseLength, parseNumber, parsePercent } from "#src/css/parse/math/values.js";
import type { Reader } from "#src/css/parse/syntax/reader.js";

// `border-image` with a gradient: the BorderBrush, which WinUI maps to the whole
// border box as CSS maps the image it slices. An image file has no brush that
// slices it, so a url() is refused.

/** The longhands of `border-image`, in the order the shorthand's slash parts come. */
export const BorderImageLonghand = {
  SOURCE: "border-image-source",
  SLICE: "border-image-slice",
  WIDTH: "border-image-width",
  OUTSET: "border-image-outset",
  REPEAT: "border-image-repeat"
} as const;

const NONE = "none";
const FILL = "fill";
const AUTO = "auto";
const ONE = "1";
const MAX_SIDES = 4;
const MAX_AXES = 2;
const REPEATS: ReadonlySet<string> = new Set(["stretch", "repeat", "round", "space"]);

/** The members the border image group is lowered from. */
export const BORDER_IMAGE_MEMBERS = Object.values(BorderImageLonghand);

/** Whether a word is a value of `border-image-repeat`. */
export function isBorderRepeat(word: string) {
  return REPEATS.has(word.toLowerCase());
}

/** Whether a word is a slice: a number, a percentage or `fill`. */
export function isBorderSlice(word: string) {
  return word.toLowerCase() === FILL || parseNumber(word) !== null || parsePercent(word) !== null;
}

function checkSlice(reader: Reader) {
  const { words } = reader;
  const hasMiddle = words.some(word => word.toLowerCase() === FILL);
  if (hasMiddle) {
    reader.error(`${BorderImageLonghand.SLICE}: ${FILL} has no WinUI meaning (a border's brush paints the border alone; paint the middle with background-image)`);
    return;
  }

  const isSlice = words.length >= 1 && words.length <= MAX_SIDES && words.every(isBorderSlice);
  if (!isSlice) {
    reader.expected("one to four numbers or percentages");
  }
}

// One width and no outset is what a BorderThickness and its brush draw.
function checkWidth(reader: Reader) {
  const isOwnWidth = reader.words.every(word => word === ONE || word.toLowerCase() === AUTO);
  if (!isOwnWidth) {
    reader.error(`${BorderImageLonghand.WIDTH}: ${reader.declaration.value} has no WinUI meaning (a border's brush is as wide as the border; set border-width)`);
  }
}

function checkOutset(reader: Reader) {
  const isInPlace = reader.words.every(word => parseLength(word) === 0);
  if (!isInPlace) {
    reader.error(`${BorderImageLonghand.OUTSET}: ${reader.declaration.value} has no WinUI meaning (a border is drawn inside the element; make the element larger, with a negative margin)`);
  }
}

// A gradient has no tile smaller than a side, so every word draws the same.
function checkRepeat(reader: Reader) {
  const { words } = reader;
  const isRepeat = words.length >= 1 && words.length <= MAX_AXES && words.every(isBorderRepeat);
  if (!isRepeat) {
    reader.expected(`one or two of ${[...REPEATS].join(", ")}`);
  }
}

const CHECKS = new Map<string, (reader: Reader) => void>([
  [BorderImageLonghand.SLICE, checkSlice],
  [BorderImageLonghand.WIDTH, checkWidth],
  [BorderImageLonghand.OUTSET, checkOutset],
  [BorderImageLonghand.REPEAT, checkRepeat]
]);

function borderBrush(reader: Reader) {
  const word = reader.single();
  const isNone = word === null || word.toLowerCase() === NONE;
  if (isNone) {
    return [];
  }

  const isFile = word.toLowerCase().startsWith("url(");
  if (isFile) {
    reader.error(`${BorderImageLonghand.SOURCE}: url() has no WinUI meaning (no brush slices an image; put an <image> with nineGrid behind the content)`);
    return [];
  }

  const result = parseGradient(word);
  if (!result.isValid) {
    reader.error(`${BorderImageLonghand.SOURCE}: ${result.reason}`);
    return [];
  }

  const { gradient } = result;
  const isPainted = gradient.kind === GradientSpecKind.SIZED || gradient.kind === GradientSpecKind.CONIC;
  if (isPainted) {
    reader.error(`${BorderImageLonghand.SOURCE}: a border's gradient is linear or radial with stops in percent, which a brush keeps at every size`);
    return [];
  }

  for (const warning of gradient.warnings) {
    reader.warn(`${BorderImageLonghand.SOURCE}: ${warning}`);
  }

  return [{
    kind: OUTPUT_CONTENT,
    property: "BorderBrush",
    xaml: gradientXaml(gradient)
  } as const];
}

function lowerBorderImage(input: GroupInput) {
  for (const [member, check] of CHECKS) {
    const reader = input.readers.get(member);
    if (reader !== undefined) {
      check(reader);
    }
  }

  const source = input.readers.get(BorderImageLonghand.SOURCE);
  return source === undefined ? [] : borderBrush(source);
}

/**
 * The property group of `border-image`. Apart from the built-in groups, as the
 * gradients are: a sheet that uses one registers it, with the gradient parser.
 */
export function borderImageGroups() {
  return [{
    members: BORDER_IMAGE_MEMBERS,
    property: "BorderBrush",
    lower: lowerBorderImage
  }] satisfies PropertyGroup[];
}
