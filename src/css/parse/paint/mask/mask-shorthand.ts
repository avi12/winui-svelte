import { isMaskPart, MaskLonghand } from "./mask-longhands.ts";
import { NO_CLIP } from "./mask-schema.ts";
import { splitCommas, splitSlash, splitWords } from "#src/css/parse/syntax/split.js";

// `mask`: per layer, an image, a position with the size after a slash, a
// repeat, one or two boxes, an operator and a mode, in any order.

const NONE = "none";
const LIST_SEPARATOR = ", ";
const MAX_SIZE_WORDS = 2;
const MAX_REPEAT_WORDS = 2;
const MAX_BOXES = 2;

const INITIAL = new Map<MaskLonghand, string>([
  [MaskLonghand.IMAGE, NONE],
  [MaskLonghand.POSITION, "0 0"],
  [MaskLonghand.SIZE, "auto"],
  [MaskLonghand.REPEAT, "repeat"],
  [MaskLonghand.ORIGIN, "border-box"],
  [MaskLonghand.CLIP, "border-box"],
  [MaskLonghand.COMPOSITE, "add"],
  [MaskLonghand.MODE, "match-source"]
]);

function takes({ longhand, word }: {
  longhand: MaskLonghand;
  word: string;
}) {
  return isMaskPart({
    longhand,
    words: [word]
  });
}

// How many words after the slash are the size: two when both are, one, or none.
function sizeWordsOf(words: readonly string[]) {
  const counts = [MAX_SIZE_WORDS, 1];
  const count = counts.find(length => words.length >= length && isMaskPart({
    longhand: MaskLonghand.SIZE,
    words: words.slice(0, length)
  })) ?? 0;
  return words.slice(0, count);
}

function isImage(word: string) {
  return word.includes("(") && !word.toLowerCase().startsWith("calc(") || word.toLowerCase() === NONE;
}

// The words of one layer sorted by what they say, or the word that says nothing of a mask.
function sortedWords(words: readonly string[]) {
  const found = new Map<MaskLonghand, string[]>();
  const boxes: string[] = [];
  const kinds = [MaskLonghand.REPEAT, MaskLonghand.COMPOSITE, MaskLonghand.MODE, MaskLonghand.POSITION] as const;
  for (const word of words) {
    const isBox = word.toLowerCase() === NO_CLIP || takes({
      longhand: MaskLonghand.ORIGIN,
      word
    });
    if (isBox) {
      boxes.push(word);
      continue;
    }

    const kind = isImage(word) ? MaskLonghand.IMAGE : kinds.find(longhand => takes({
      longhand,
      word
    }));
    const isUnknown = kind === undefined;
    if (isUnknown) {
      return {
        isValid: false,
        word
      } as const;
    }

    found.set(kind, [...found.get(kind) ?? [], word]);
  }

  return {
    isValid: true,
    found,
    boxes
  } as const;
}

function failure(reason: string) {
  return {
    isValid: false,
    reason
  } as const;
}

function layerValues(text: string) {
  const [before = "", after = "", ...others] = splitSlash(text);
  const hasSize = after !== "";
  const sizeWords = sizeWordsOf(splitWords(after));
  const isSizeMissing = others.length > 0 || hasSize && sizeWords.length === 0;
  if (isSizeMissing) {
    return failure(`expected a size after the slash, found "${after}"`);
  }

  const sorted = sortedWords([...splitWords(before), ...splitWords(after).slice(sizeWords.length)]);
  if (!sorted.isValid) {
    return failure(`expected an image, a position / size, a repeat, boxes, an operator and a mode, found "${sorted.word}"`);
  }

  const { found, boxes } = sorted;
  const isCrowded = boxes.length > MAX_BOXES || (found.get(MaskLonghand.IMAGE)?.length ?? 0) > 1 || (found.get(MaskLonghand.REPEAT)?.length ?? 0) > MAX_REPEAT_WORDS;
  if (isCrowded) {
    return failure(`expected one image, one repeat and at most two boxes a layer, found "${text}"`);
  }

  const values = new Map(INITIAL);
  for (const [longhand, words] of found) {
    values.set(longhand, words.join(" "));
  }

  const isSized = sizeWords.length > 0;
  if (isSized) {
    values.set(MaskLonghand.SIZE, sizeWords.join(" "));
  }

  const origin = boxes.find(box => box.toLowerCase() !== NO_CLIP);
  const hasOrigin = origin !== undefined;
  if (hasOrigin) {
    values.set(MaskLonghand.ORIGIN, origin);
  }

  const clip = boxes.find(box => box.toLowerCase() === NO_CLIP) ?? boxes.at(-1);
  const hasClip = clip !== undefined;
  if (hasClip) {
    values.set(MaskLonghand.CLIP, clip);
  }

  return {
    isValid: true,
    values
  } as const;
}

/** A `mask` as the values of its longhands, each a list with one value per layer; `reason` for what is not a mask. */
export function maskShorthand(text: string) {
  const layers: ReadonlyMap<MaskLonghand, string>[] = [];
  for (const layer of splitCommas(text)) {
    const result = layerValues(layer);
    if (!result.isValid) {
      return result;
    }

    layers.push(result.values);
  }

  return {
    isValid: true,
    values: new Map([...INITIAL.keys()].map(longhand => {
      const lists = layers.map(values => values.get(longhand) ?? "");
      // The images are the count of the layers; a list of one repeats over them
      const isOneEnough = longhand !== MaskLonghand.IMAGE && lists.every(value => value === lists[0]);
      return [longhand, isOneEnough ? lists[0] ?? "" : lists.join(LIST_SEPARATOR)] as const;
    }))
  } as const;
}
