import { discreteGroup } from "#src/css/translate/animation/discrete-properties.js";
import { enumMap, keywordProperty, OUTPUT_WRITE, setter } from "#src/css/translate/engine/property-kit.js";
import type { GroupInput, PropertyGroup, WriteContext } from "#src/css/translate/engine/property-kit.js";
import { parseNumber } from "#src/css/parse/math/values.js";
import { textTransforms } from "#src/css/runtime/sheets/text-transforms.js";

/**
 * `line-clamp` (and `-webkit-line-clamp`): a number of lines, or `none`. It sets
 * MaxLines, and wraps the text and trims with an ellipsis as the clamp implies;
 * `text-wrap` and `text-overflow` win where they are written too.
 */
function lineClamp(input: GroupInput) {
  const member = input.computed.has("line-clamp") ? "line-clamp" : "-webkit-line-clamp";
  const reader = input.reading(member);
  const word = reader.single();
  const isWordMissing = word === null;
  if (isWordMissing) {
    return [];
  }

  const isNone = word.toLowerCase() === "none";
  if (isNone) {
    return [setter({
      property: "MaxLines",
      value: "0"
    })];
  }

  const lines = parseNumber(word);
  const isCount = lines !== null && Number.isInteger(lines) && lines > 0;
  if (!isCount) {
    reader.expectedToken({
      what: "none or a whole number of lines",
      token: word
    });
    return [];
  }

  return [
    setter({
      property: "TextWrapping",
      value: "Wrap"
    }),
    setter({
      property: "TextTrimming",
      value: "CharacterEllipsis"
    }),
    setter({
      property: "MaxLines",
      value: String(lines)
    })
  ];
}

/** `box-sizing`: a WinUI Width and Height include padding and border, so border-box is the only kind. */
function boxSizing(input: GroupInput) {
  const reader = input.reading("box-sizing");
  const word = reader.single()?.toLowerCase();
  const isContentBox = word === "content-box";
  if (isContentBox) {
    reader.error("box-sizing: content-box has no WinUI meaning (a WinUI Width and Height include the padding and border, as border-box does; add the padding to the width)");
  }

  return [];
}

const TEXT_TRANSFORM = "text-transform";
const TEXT_TRANSFORM_TARGET = "text-transform";
const WORD_START = /(^|[\s\p{Pd}\p{Ps}\p{Pi}"/])(\p{L})/gu;

// The ASCII a keyboard types and its full-width form, which Unicode puts the same distance apart; the space has one of its own.
const NARROW = /[!-~]/gu;
const FULL_WIDTH_DISTANCE = 0xFEE0;
const FULL_WIDTH_SPACE = "\u3000";
const HALF_WIDTH_KANA = /[\uFF61-\uFF9F]+/gu;
const SMALL_KANA = "ぁぃぅぇぉっゃゅょゎゕゖァィゥェォッャュョヮヵヶㇰㇱㇲㇳㇴㇵㇶㇷㇸㇹㇺㇻㇼㇽㇾㇿ";
const FULL_KANA = "あいうえおつやゆよわかけアイウエオツヤユヨワカケクシストヌハヒフヘホムラリルレロ";
const ANY_SMALL_KANA = new RegExp(`[${SMALL_KANA}]`, "gu");

function fullWidth(text: string) {
  return text
    .replace(NARROW, character => String.fromCharCode(character.charCodeAt(0) + FULL_WIDTH_DISTANCE))
    .replaceAll(" ", FULL_WIDTH_SPACE)
    .replace(HALF_WIDTH_KANA, kana => kana.normalize("NFKC"));
}

/** The changes `text-transform` names, in the order CSS makes them; `none` is no change. */
const TEXT_TRANSFORMS: ReadonlyMap<string, (text: string) => string> = new Map([
  ["uppercase", text => text.toUpperCase()],
  ["lowercase", text => text.toLowerCase()],
  ["capitalize", text => text.replace(WORD_START, (_match, before: string, letter: string) => `${before}${letter.toUpperCase()}`)],
  ["full-width", fullWidth],
  ["full-size-kana", text => text.replace(ANY_SMALL_KANA, kana => FULL_KANA.charAt(SMALL_KANA.indexOf(kana)))]
]);
const LETTER_CASES = ["uppercase", "lowercase", "capitalize"];

function textTransform(input: GroupInput) {
  const reader = input.reading(TEXT_TRANSFORM);
  const words = reader.words.map(word => word.toLowerCase());
  const isNone = words.length === 1 && words[0] === "none";
  if (isNone) {
    return [];
  }

  const unknown = words.find(word => !TEXT_TRANSFORMS.has(word));
  const isRepeated = new Set(words).size < words.length || words.filter(word => LETTER_CASES.includes(word)).length > 1;
  const isUnreadable = unknown !== undefined || isRepeated;
  if (isUnreadable) {
    reader.expectedToken({
      what: "none, or one of uppercase, lowercase and capitalize, with full-width or full-size-kana",
      token: unknown ?? reader.declaration.value
    });
    return [];
  }

  return [{
    kind: OUTPUT_WRITE,
    target: TEXT_TRANSFORM_TARGET,
    value: words.join(" ")
  } as const];
}

// The text the element shows is written again with the transforms; the source text stays in the tree.
function applyTextTransform({ control, value, refreshText }: WriteContext) {
  const named = value.split(" ");
  const transforms = [...TEXT_TRANSFORMS].flatMap(([name, change]) => named.includes(name) ? [change] : []);
  textTransforms.set(control, text => {
    let changed = text;
    for (const change of transforms) {
      changed = change(changed);
    }

    return changed;
  });
  refreshText();
  return () => {
    textTransforms.delete(control);
    refreshText();
  };
}

const WORD_BREAK = "word-break";
const OVERFLOW_WRAP = "overflow-wrap";
const TEXT_WRAP = "text-wrap";
const WHITE_SPACE = "white-space";
const NO_WRAP: ReadonlySet<string> = new Set(["nowrap", "pre"]);
const WITHIN_WORDS = "Wrap";

/** `overflow-wrap`: whether a word wider than the line breaks, which is what WinUI's Wrap does and WrapWholeWords does not. */
const overflowWrap = keywordProperty({
  member: OVERFLOW_WRAP,
  property: "TextWrapping",
  choices: enumMap([
    ["normal", "WrapWholeWords"],
    ["break-word", WITHIN_WORDS],
    ["anywhere", WITHIN_WORDS]
  ])
});

// Where a line may break inside a word, for the lines that wrap: it breaks when either property says so.
function wordWrapping(input: GroupInput) {
  const wrappings = [discreteGroup(WORD_BREAK), overflowWrap].flatMap(group => (
    group.members.some(member => input.readers.has(member)) ? group.lower(input) : []
  ));
  const wrap = input.computed.get(TEXT_WRAP) ?? input.computed.get(WHITE_SPACE);
  const isOneLine = wrap !== undefined && NO_WRAP.has(wrap.value.trim().toLowerCase());
  const within = wrappings.find(({ value }) => value === WITHIN_WORDS);
  return isOneLine ? [] : [within ?? wrappings].flat().slice(0, 1);
}

const USER_SELECT = "user-select";
const BOX_SIZING = "box-sizing";
const LINE_CLAMP = ["line-clamp", "-webkit-line-clamp"];

/** The properties of browser stylesheets that WinUI has a plain counterpart or no-op for. */
export const COMPAT_MEMBERS = [TEXT_TRANSFORM, WORD_BREAK, OVERFLOW_WRAP, USER_SELECT, BOX_SIZING, ...LINE_CLAMP];

/**
 * `text-transform`, `word-break`, `overflow-wrap`, `user-select`, `line-clamp` and `box-sizing`,
 * which a stylesheet written for browsers carries. All but the breaking of words come before the built-in
 * groups, so `text-wrap` and `text-overflow` win where they are written too.
 */
export function compatGroups() {
  const fallbacks = [
    {
      members: [TEXT_TRANSFORM],
      lower: textTransform,
      writes: {
        [TEXT_TRANSFORM_TARGET]: applyTextTransform
      }
    },
    {
      members: [BOX_SIZING],
      lower: boxSizing
    },
    {
      members: LINE_CLAMP,
      lower: lineClamp
    },
    discreteGroup(USER_SELECT)
  ].map(group => ({
    ...group,
    isFallback: true
  } satisfies PropertyGroup));
  return [...fallbacks, {
    members: [WORD_BREAK, OVERFLOW_WRAP],
    property: "TextWrapping",
    lower: wordWrapping
  } satisfies PropertyGroup];
}
