import { cssBoxOf, isGeometryBox } from "#src/css/parse/paint/clip/geometry-boxes.js";
import { lengthsOf } from "#src/css/parse/paint/clip/clip-length.js";
import { positionOf } from "#src/css/parse/paint/clip/position.js";
import { maskSourceOf } from "./mask-image.ts";
import { MaskFit, MaskOperator, MaskTiling, NO_CLIP } from "./mask-schema.ts";
import type { MaskLayer } from "./mask-schema.ts";
import { splitCommas, splitWords } from "#src/css/parse/syntax/split.js";

// The longhands of `mask`, each a list with one value per image. A value reads
// into the part of a layer it sets, or null when it is not one.

/** The longhands of `mask`, by the part each says. */
export const MaskLonghand = {
  IMAGE: "mask-image",
  POSITION: "mask-position",
  SIZE: "mask-size",
  REPEAT: "mask-repeat",
  ORIGIN: "mask-origin",
  CLIP: "mask-clip",
  COMPOSITE: "mask-composite",
  MODE: "mask-mode"
} as const;

/** One of the `MaskLonghand` values. */
export type MaskLonghand = (typeof MaskLonghand)[keyof typeof MaskLonghand];

type Part = Partial<Omit<MaskLayer, "source">>;

const AUTO = "auto";
const NONE = "none";
const REPEAT = "repeat";
const REPEAT_WORDS = 2;
const FITS: ReadonlySet<string> = new Set(Object.values(MaskFit));
const TILINGS = new Map<string, MaskTiling | undefined>([
  [REPEAT, undefined],
  ...Object.values(MaskTiling).map(tiling => [tiling, tiling] as const)
]);
const OPERATORS = new Map<string, MaskOperator | undefined>([
  ["add", undefined],
  ...Object.values(MaskOperator).map(operator => [operator, operator] as const)
]);
// The names -webkit-mask-clip and -origin had for the boxes
const OLD_BOXES = new Map([
  ["border", "border-box"],
  ["padding", "padding-box"],
  ["content", "content-box"]
]);
const LUMINANCE = "luminance";
const MODES = new Map<string, Part>([
  ["match-source", {}],
  ["alpha", {}],
  [LUMINANCE, { isLuminance: true }]
]);

function sizePart(words: readonly string[]) {
  const [first = "", second = AUTO] = words.map(word => word.toLowerCase());
  const isFit = words.length === 1 && FITS.has(first);
  if (isFit) {
    return { size: first === MaskFit.COVER ? MaskFit.COVER : MaskFit.CONTAIN } satisfies Part;
  }

  const isAutomatic = first === AUTO && second === AUTO;
  if (isAutomatic) {
    return {};
  }

  const sides = [first, second].map(word => word === AUTO ? null : lengthsOf([word])?.[0]);
  const [width, height] = sides;
  const isUnreadable = words.length > sides.length || width === undefined || height === undefined;
  return isUnreadable ? null : {
    size: {
      width,
      height
    }
  } satisfies Part;
}

function repeatPart(words: readonly string[]) {
  const [first = "", second = first] = words.map(word => word.toLowerCase());
  const isAcross = words.length === 1 && first === "repeat-x";
  if (isAcross) {
    return { down: MaskTiling.ONCE } satisfies Part;
  }

  const isDown = words.length === 1 && first === "repeat-y";
  if (isDown) {
    return { across: MaskTiling.ONCE } satisfies Part;
  }

  const isUnreadable = words.length > REPEAT_WORDS || !TILINGS.has(first) || !TILINGS.has(second);
  if (isUnreadable) {
    return null;
  }

  const [across, down] = [TILINGS.get(first), TILINGS.get(second)];
  return {
    ...across !== undefined && {
       across 
    },
    ...down !== undefined && {
       down 
    }
  } satisfies Part;
}

function boxOf(word: string) {
  const lower = word.toLowerCase();
  const modern = OLD_BOXES.get(lower) ?? lower;
  return isGeometryBox(modern) ? { box: cssBoxOf(modern) } : null;
}

function originPart([word = ""]: readonly string[]) {
  const found = boxOf(word);
  const isUnreadable = found === null;
  if (isUnreadable) {
    return null;
  }

  return found.box === undefined ? {} : { origin: found.box } satisfies Part;
}

function clipPart([word = ""]: readonly string[]) {
  const isUnclipped = word.toLowerCase() === NO_CLIP;
  if (isUnclipped) {
    return { clip: NO_CLIP } satisfies Part;
  }

  const found = boxOf(word);
  const isUnreadable = found === null;
  if (isUnreadable) {
    return null;
  }

  return found.box === undefined ? {} : { clip: found.box } satisfies Part;
}

function positionPart(words: readonly string[]) {
  const position = positionOf(words);
  return position === null ? null : { position } satisfies Part;
}

function compositePart([word = ""]: readonly string[]) {
  const lower = word.toLowerCase();
  const operator = OPERATORS.get(lower);
  const isUnreadable = !OPERATORS.has(lower);
  if (isUnreadable) {
    return null;
  }

  return operator === undefined ? {} : { operator } satisfies Part;
}

const PARTS = new Map<string, {
  read(words: readonly string[]): Part | null;
  expected: string;
}>([
  [MaskLonghand.POSITION, {
    read: positionPart,
    expected: "a position (sides, lengths in px, percentages, or a side with a distance from it)"
  }],
  [MaskLonghand.SIZE, {
    read: sizePart,
    expected: "auto, cover, contain, or one or two lengths or percentages"
  }],
  [MaskLonghand.REPEAT, {
    read: repeatPart,
    expected: "repeat, repeat-x, repeat-y, no-repeat, space or round"
  }],
  [MaskLonghand.ORIGIN, {
    read: originPart,
    expected: "border-box, padding-box or content-box"
  }],
  [MaskLonghand.CLIP, {
    read: clipPart,
    expected: "border-box, padding-box, content-box or no-clip"
  }],
  [MaskLonghand.COMPOSITE, {
    read: compositePart,
    expected: "add, subtract, intersect or exclude"
  }],
  [MaskLonghand.MODE, {
    read: ([word = ""]) => MODES.get(word.toLowerCase()) ?? null,
    expected: "match-source, alpha or luminance"
  }]
]);

/** Whether words are a value of a mask longhand other than the image. */
export function isMaskPart({ longhand, words }: {
  longhand: MaskLonghand;
  words: readonly string[];
}) {
  const part = words.length === 0 ? null : PARTS.get(longhand)?.read(words) ?? null;
  return part !== null;
}

function failure({ member, reason }: {
  member: string;
  reason: string;
}) {
  return {
    isValid: false,
    member,
    reason
  } as const;
}

/**
 * The layers the longhands say, from their values by name: one per image, a
 * shorter list repeating over the images as in CSS. `none` is no layers; what
 * cannot be read says which longhand and why.
 */
export function maskLayersOf(values: ReadonlyMap<string, string>) {
  const imageText = values.get(MaskLonghand.IMAGE) ?? NONE;
  const isNone = imageText.trim().toLowerCase() === NONE;
  const images = isNone ? [] : splitCommas(imageText);
  const layers: MaskLayer[] = [];
  const warnings: string[] = [];
  for (const image of images) {
    const result = maskSourceOf(image);
    if (!result.isValid) {
      return failure({
        member: MaskLonghand.IMAGE,
        reason: result.reason
      });
    }

    warnings.push(...result.warnings);
    layers.push({ source: result.source });
  }

  for (const [longhand, { read, expected }] of PARTS) {
    const texts = splitCommas(values.get(longhand) ?? "");
    const isUnset = !values.has(longhand);
    if (isUnset) {
      continue;
    }

    const parts = texts.map(text => read(splitWords(text)));
    const iUnread = parts.indexOf(null);
    const isUnreadable = iUnread >= 0;
    if (isUnreadable) {
      return failure({
        member: longhand,
        reason: `expected ${expected}, found "${texts[iUnread] ?? ""}"`
      });
    }

    for (const [iLayer, layer] of layers.entries()) {
      Object.assign(layer, parts[iLayer % parts.length]);
    }
  }

  return {
    isValid: true,
    layers,
    warnings
  } as const;
}
