import { imageFileOf, isImageSet } from "#src/css/parse/background/background-image.js";
import { BackgroundLonghand } from "#src/css/parse/background/background-layers.js";
import { parseColor } from "#src/css/parse/color/colors.js";
import { isClear } from "#src/css/parse/gradient/opaque.js";
import { GradientSpecKind } from "#src/css/parse/gradient/shared.js";
import { parseGradient } from "#src/css/parse/paint/gradients.js";
import { isMaskPart, MaskLonghand } from "#src/css/parse/paint/mask/mask-longhands.js";
import type { Reader } from "#src/css/parse/syntax/reader.js";
import { splitCommas, splitSlash, splitWords } from "#src/css/parse/syntax/split.js";
import type { ExpansionInput, PropertyGroup } from "#src/css/translate/engine/property-kit.js";
import type { Declaration } from "#src/css/translate/types.js";
import { expandPosition } from "./background-position.ts";

// The build's side of `background`: the whole shorthand, any number of layers,
// as the longhands a window reads.

const COLOR = "background-color";
const POSITION = "background-position";
const ATTACHMENT = "background-attachment";
const NONE = "none";
const TEXT = "text";
const TRANSPARENT = "transparent";
const LIST_SEPARATOR = ", ";
const MAX_SIZE_WORDS = 2;
const MAX_BOXES = 2;
const ATTACHMENTS: ReadonlySet<string> = new Set(["scroll", "fixed", "local"]);
const LAYER_WORDS = "an image, a position / size, a repeat, scroll, one or two boxes, or a color (in the last layer)";
const { IMAGE, SIZE, REPEAT, ORIGIN, CLIP } = BackgroundLonghand;

const INITIAL = new Map<string, string>([
  [IMAGE, NONE],
  [POSITION, "0% 0%"],
  [SIZE, "auto"],
  [REPEAT, "repeat"],
  [ORIGIN, "padding-box"],
  [CLIP, "border-box"]
]);

type LayerValues = ReadonlyMap<string, readonly string[]>;

function takes({ longhand, words }: {
  longhand: MaskLonghand;
  words: readonly string[];
}) {
  return isMaskPart({
    longhand,
    words
  });
}

function isImage(word: string) {
  return word.toLowerCase() === NONE || imageFileOf(word) !== null || isImageSet(word) || /^[\w-]+-gradient\(/iu.test(word);
}

// Which longhand a word of a layer is for.
function kindOf(word: string) {
  const lower = word.toLowerCase();
  const isBox = lower === TEXT || takes({
    longhand: MaskLonghand.ORIGIN,
    words: [word]
  });
  const kinds: readonly (readonly [string, boolean])[] = [
    [IMAGE, isImage(word)],
    [REPEAT, takes({
      longhand: MaskLonghand.REPEAT,
      words: [word]
    })],
    [CLIP, isBox],
    [ATTACHMENT, ATTACHMENTS.has(lower)],
    [POSITION, takes({
      longhand: MaskLonghand.POSITION,
      words: [word]
    })],
    [COLOR, parseColor(word) !== null || lower.startsWith("var(")]
  ];
  return kinds.find(([, isKind]) => isKind)?.[0];
}

// The words after the slash that are the size.
function sizeWordsOf(words: readonly string[]) {
  const count = [MAX_SIZE_WORDS, 1].find(length => words.length >= length && takes({
    longhand: MaskLonghand.SIZE,
    words: words.slice(0, length)
  })) ?? 0;
  return words.slice(0, count);
}

// The words of one layer by the longhand each is for; null after an error.
function layerValues({ text, reader }: {
  text: string;
  reader: Reader;
}) {
  const [before = "", after] = splitSlash(text);
  const afterWords = splitWords(after ?? "");
  const sizeWords = sizeWordsOf(afterWords);
  const isSizeMissing = after !== undefined && sizeWords.length === 0;
  if (isSizeMissing) {
    return reader.expectedToken({
      what: "a size after the slash (auto, cover, contain, lengths or percentages)",
      token: after
    });
  }

  const values = new Map<string, string[]>(sizeWords.length === 0 ? [] : [[SIZE, [...sizeWords]]]);
  for (const word of [...splitWords(before), ...afterWords.slice(sizeWords.length)]) {
    const kind = kindOf(word);
    const isUnknown = kind === undefined;
    if (isUnknown) {
      return reader.expectedToken({
        what: LAYER_WORDS,
        token: word
      });
    }

    values.set(kind, [...values.get(kind) ?? [], word]);
  }

  const isCrowded = [IMAGE, COLOR, ATTACHMENT].some(longhand => (values.get(longhand)?.length ?? 0) > 1) || (values.get(CLIP)?.length ?? 0) > MAX_BOXES;
  return isCrowded ? reader.expectedToken({
    what: `one of each of ${LAYER_WORDS}`,
    token: text
  }) : values;
}

// One box is where the image is placed and shown; the first of two places it. `text` only shows it.
function boxesOf(values: LayerValues) {
  const boxes = values.get(CLIP) ?? [];
  const isText = boxes.some(box => box.toLowerCase() === TEXT);
  const [origin = ""] = boxes.filter(box => box.toLowerCase() !== TEXT);
  return {
    origin,
    clip: isText ? TEXT : boxes.at(-1) ?? ""
  };
}

function longhandValue({ values, longhand }: {
  values: LayerValues;
  longhand: string;
}) {
  const { origin, clip } = boxesOf(values);
  const written = new Map<string, string>([[ORIGIN, origin], [CLIP, clip]]).get(longhand) ?? values.get(longhand)?.join(" ") ?? "";
  return written === "" ? INITIAL.get(longhand) ?? "" : written;
}

// Whether what is under an image can show through it.
function isSeeThrough(image: string) {
  const result = parseGradient(image);
  const isGradient = result.isValid;
  if (!isGradient) {
    return true;
  }

  const { gradient } = result;
  const isPainted = gradient.kind === GradientSpecKind.SIZED || gradient.kind === GradientSpecKind.CONIC;
  return (isPainted ? gradient.spec.stops : gradient.stops).some(isClear);
}

function checkAttachment({ reader, words }: {
  reader: Reader;
  words: readonly string[];
}) {
  const [other] = words.filter(word => word.toLowerCase() !== "scroll");
  const isOther = other !== undefined;
  if (isOther) {
    reader.error(`${ATTACHMENT}: expected scroll, found "${other}"`);
  }
}

/** `background`, with any number of layers and the color in the last one, as its longhands; what is not written is left out where nothing could have set it. */
function expandBackground({ declaration, reader }: ExpansionInput) {
  const layers = splitCommas(declaration.value).map(text => layerValues({
    text,
    reader
  }));
  const read = layers.filter(values => values !== null);
  const isUnread = read.length !== layers.length;
  if (isUnread) {
    return [];
  }

  const isColorEarly = read.slice(0, -1).some(values => values.has(COLOR));
  if (isColorEarly) {
    reader.error("background: a color belongs to the last layer, below every image");
    return [];
  }

  for (const values of read) {
    checkAttachment({
      reader,
      words: values.get(ATTACHMENT) ?? []
    });
  }

  function longhand({ property, value }: {
    property: string;
    value: string;
  }) {
    return {
      ...declaration,
      property,
      value
    } satisfies Declaration;
  }

  const [color] = read.at(-1)?.get(COLOR) ?? [];
  const images = read.map(values => values.get(IMAGE)?.[0] ?? NONE);
  const drawn = images.filter(image => image.toLowerCase() !== NONE);
  const isColorOnly = drawn.length === 0;
  if (isColorOnly) {
    return [longhand({
      property: COLOR,
      value: color ?? TRANSPARENT
    })];
  }

  // A file is laid out by every one of them, so an earlier rule's must not stay
  const hasFile = drawn.some(image => imageFileOf(image) !== null);
  const written = [...INITIAL.keys()].filter(property => {
    const isWritten = read.some(values => values.has(property) || (property === ORIGIN && values.has(CLIP)));
    return property === IMAGE || isWritten || (hasFile && property !== ORIGIN && property !== CLIP);
  });
  const hasColor = color !== undefined || drawn.some(isSeeThrough);
  return [
    ...hasColor ? [longhand({
      property: COLOR,
      value: color ?? TRANSPARENT
    })] : [],
    ...written.flatMap(property => {
      const list = longhand({
        property,
        value: read.map(values => longhandValue({
          values,
          longhand: property
        })).join(LIST_SEPARATOR)
      });
      return property === POSITION ? expandPosition({
        declaration: list,
        reader
      }) : [list];
    })
  ];
}

// `scroll` is what a background does, so it says nothing to a window.
function expandAttachment({ declaration, reader }: ExpansionInput) {
  checkAttachment({
    reader,
    words: splitCommas(declaration.value)
  });
  return [];
}

// Written beside background-clip in every recipe for gradient text.
function expandPrefixedClip({ declaration }: ExpansionInput) {
  return [{
    ...declaration,
    property: CLIP
  } satisfies Declaration];
}

/** The shorthands of `background` that only the build expands: a sheet reaches a window as its longhands. */
export function backgroundBuildGroups() {
  return [{
    members: [],
    lower: () => [],
    shorthands: new Map([
      ["background", expandBackground],
      [ATTACHMENT, expandAttachment],
      [`-webkit-${CLIP}`, expandPrefixedClip]
    ])
  }] satisfies PropertyGroup[];
}
