import { SIDES, thicknessGroup } from "#src/css/translate/layout/box-properties.js";
import { lengthProperty, setter } from "#src/css/translate/engine/property-kit.js";
import type { GroupInput, Output, PropertyGroup } from "#src/css/translate/engine/property-kit.js";
import { parseLength } from "#src/css/parse/math/values.js";
import { NOT_A_NUMBER, UNBOUNDED } from "#src/css/parse/syntax/reader.js";
import type { Declaration, Rule } from "#src/css/translate/types.js";
import { ANCHOR_WORD } from "#src/css/translate/anchor/anchor-word.js";

// The sizes and margins that depend on the content or on the room there is.
// WinUI has no word for them, but an element whose size is Auto (NaN) is as big
// as its content unless its alignment stretches it, and never bigger than its
// room: that is what `fit-content` says, and an alignment is what an `auto`
// margin says. Apart from the built-in groups, whose place these take, so a
// window whose sheets have none of it carries none of it.

const AUTO = "auto";
const FIT_CONTENT = "fit-content";
const MAX_CONTENT = "max-content";
const MIN_CONTENT = "min-content";
const STRETCH = "stretch";
const FIELD_SIZING = "field-sizing";
const CONTENT = "content";
const FIT_FUNCTION = /^fit-content\((.*)\)$/isu;
const CONTENT_WORDS: ReadonlySet<string> = new Set([FIT_CONTENT, MAX_CONTENT, MIN_CONTENT]);
// The alignments an element whose size is its content's cannot keep: it does not stretch.
const STRETCHING: ReadonlySet<string> = new Set([STRETCH, "normal", AUTO]);
const MARGIN = "margin";

interface Axis {
  readonly size: "width" | "height";
  readonly property: "Width" | "Height";
  readonly self: "justify-self" | "align-self";
  readonly alignment: "HorizontalAlignment" | "VerticalAlignment";
  readonly near: (typeof SIDES)[number];
  readonly far: (typeof SIDES)[number];
  /** The names of the near and far alignments. */
  readonly names: readonly [string, string];
}

const HORIZONTAL: Axis = {
  size: "width",
  property: "Width",
  self: "justify-self",
  alignment: "HorizontalAlignment",
  near: "left",
  far: "right",
  names: ["Left", "Right"]
};
const VERTICAL: Axis = {
  size: "height",
  property: "Height",
  self: "align-self",
  alignment: "VerticalAlignment",
  near: "top",
  far: "bottom",
  names: ["Top", "Bottom"]
};
const AXES = [HORIZONTAL, VERTICAL] as const;

function wordOf(declaration: Declaration | undefined) {
  return declaration?.value.trim().toLowerCase() ?? AUTO;
}

function isAnchored(word: string) {
  return word.startsWith(ANCHOR_WORD);
}

function isAutoMargin({ input, side }: {
  input: GroupInput;
  side: string;
}) {
  return wordOf(input.computed.get(`${MARGIN}-${side}`)) === AUTO && input.computed.has(`${MARGIN}-${side}`);
}

// The margins that are lengths, with nothing for an `auto` one; and the side each axis is pushed to by those.
function lowerMargins(input: GroupInput) {
  const lengths = new Map([...input.readers].filter(([, reader]) => {
    const word = wordOf(reader.declaration);
    return word !== AUTO && !isAnchored(word);
  }));
  const outputs: Output[] = thicknessGroup({
    name: MARGIN,
    property: "Margin"
  }).lower({
    ...input,
    readers: lengths
  });
  for (const { near, far, alignment, names } of AXES) {
    const isNearAuto = isAutoMargin({
      input,
      side: near
    });
    const isFarAuto = isAutoMargin({
      input,
      side: far
    });
    const pushed = isNearAuto ? names[1] : names[0];
    const isPushed = isNearAuto || isFarAuto;
    if (isPushed) {
      outputs.push(
        setter({
          property: alignment,
          value: isNearAuto && isFarAuto ? "Center" : pushed
        })
      );
    }
  }

  return outputs;
}

function plainLength({ input, member, property, extra }: {
  input: GroupInput;
  member: string;
  property: string;
  extra: readonly [string, string][];
}) {
  const isWritten = input.readers.has(member);
  return isWritten ? lengthProperty({
    member,
    property,
    extra: new Map(extra)
  }).lower(input) : [];
}

// The widest a `fit-content(300px)` or a maximum of its own lets the element be.
function smallest(words: readonly string[]) {
  const lengths = words.map(word => parseLength(word)).filter(length => length !== null);
  return lengths.length === 0 ? null : String(Math.min(...lengths));
}

/** What the size, the minimum and the maximum of an axis say together, `null` for nothing. */
interface Extent {
  size: string | null;
  min: string | null;
  max: string | null;
  alignment: string | null;
}

// WinUI has no longest word to measure: the width of a min-content box is not a size it can be asked for.
function rejectNarrowest({ input, axis }: {
  input: GroupInput;
  axis: Axis;
}) {
  const members = axis === HORIZONTAL ? [axis.size, `min-${axis.size}`, `max-${axis.size}`] : [];
  const member = members.find(name => wordOf(input.computed.get(name)) === MIN_CONTENT);
  const isRejected = member !== undefined;
  if (isRejected) {
    input.reading(member).expected("a length in px, auto, fit-content or max-content");
  }

  return isRejected;
}

function extentOf({ input, axis }: {
  input: GroupInput;
  axis: Axis;
}) {
  const sizeWord = wordOf(input.computed.get(axis.size));
  const minWord = wordOf(input.computed.get(`min-${axis.size}`));
  const maxWord = wordOf(input.computed.get(`max-${axis.size}`));
  const isField = wordOf(input.computed.get(FIELD_SIZING)) === CONTENT && sizeWord === AUTO;
  const fit = FIT_FUNCTION.exec(sizeWord)?.[1];
  const pixels = parseLength(sizeWord);
  const extent: Extent = {
    size: null,
    min: null,
    max: null,
    alignment: null
  };
  const isStretched = sizeWord === STRETCH;
  if (isStretched) {
    extent.size = NOT_A_NUMBER;
    extent.alignment = "Stretch";
  }

  const isContentSized = CONTENT_WORDS.has(sizeWord) || fit !== undefined || isField;
  const isContentLeast = CONTENT_WORDS.has(minWord);
  const isContentMost = CONTENT_WORDS.has(maxWord);
  const isGrowing = pixels !== null && isContentLeast;
  const isCapped = isContentMost && !isGrowing;
  const isSizedByContent = isContentSized || isGrowing || isCapped;
  if (isSizedByContent) {
    extent.size = NOT_A_NUMBER;
    extent.alignment = axis.names[0];
  }

  if (isGrowing) {
    // At least the size, and the content where that is bigger
    extent.min = smallest([sizeWord, maxWord]);
    extent.max = input.computed.has(`max-${axis.size}`) ? UNBOUNDED : null;
  } else if (isCapped && pixels !== null) {
    extent.max = String(pixels);
  } else if (fit !== undefined) {
    extent.max = smallest([fit, maxWord]);
  }

  return extent;
}

function lowerAxis({ input, axis }: {
  input: GroupInput;
  axis: Axis;
}) {
  const isRejected = rejectNarrowest({
    input,
    axis
  });
  if (isRejected) {
    return [];
  }

  const extent = extentOf({
    input,
    axis
  });
  const selfWord = wordOf(input.computed.get(axis.self));
  const isPushed = [axis.near, axis.far].some(side => isAutoMargin({
    input,
    side
  }));
  const isAligned = extent.alignment !== null && !isPushed && (STRETCHING.has(selfWord) || extent.alignment === "Stretch");
  const parts = [
    {
      member: axis.size,
      property: axis.property,
      value: extent.size,
      extra: [[AUTO, NOT_A_NUMBER], ["100%", NOT_A_NUMBER]]
    },
    {
      member: `min-${axis.size}`,
      property: `Min${axis.property}`,
      value: extent.min,
      extra: [[AUTO, "0"], [FIT_CONTENT, "0"], [MAX_CONTENT, "0"], [MIN_CONTENT, "0"]]
    },
    {
      member: `max-${axis.size}`,
      property: `Max${axis.property}`,
      value: extent.max,
      extra: [["none", UNBOUNDED], [FIT_CONTENT, UNBOUNDED], [MAX_CONTENT, UNBOUNDED], [MIN_CONTENT, UNBOUNDED]]
    }
  ] satisfies {
    member: string;
    property: string;
    value: string | null;
    extra: [string, string][];
  }[];
  return [
    ...parts.flatMap(({ member, property, value, extra }) => {
      const hasValue = value !== null;
      if (hasValue) {
        return [setter({
          property,
          value
        })];
      }

      return isAnchored(wordOf(input.computed.get(member))) ? [] : plainLength({
        input,
        member,
        property,
        extra
      });
    }),
    ...isAligned ? [setter({
      property: axis.alignment,
      value: extent.alignment ?? ""
    })] : []
  ];
}

function lowerFieldSizing(input: GroupInput) {
  const reader = input.reading(FIELD_SIZING);
  const isKnown = [CONTENT, "fixed"].includes(wordOf(reader.declaration));
  if (!isKnown) {
    reader.expected("content or fixed");
  }

  return [];
}

const MARGIN_MEMBERS = [MARGIN, ...SIDES.map(side => `${MARGIN}-${side}`)];
const SIZE_MEMBERS = AXES.flatMap(({ size }) => [size, `min-${size}`, `max-${size}`]);

/** `auto` margins, and the sizes made from the content or the room: they take the place of the built-in groups. */
export function sizingGroups() {
  return [
    {
      members: MARGIN_MEMBERS,
      replaces: [MARGIN],
      lower: lowerMargins
    },
    ...AXES.map(axis => ({
      members: [axis.size, `min-${axis.size}`, `max-${axis.size}`, FIELD_SIZING],
      replaces: [axis.size, `min-${axis.size}`, `max-${axis.size}`],
      lower: (input: GroupInput) => lowerAxis({
        input,
        axis
      })
    })),
    {
      members: [FIELD_SIZING],
      lower: lowerFieldSizing
    }
  ] satisfies PropertyGroup[];
}

/** Whether a rule has a margin or a size only this group reads. */
export function usesSizing(rule: Rule) {
  return rule.declarations.some(declaration => {
    const { property } = declaration;
    const word = wordOf(declaration);
    const isAuto = MARGIN_MEMBERS.includes(property) && word === AUTO;
    const isAnchor = [...MARGIN_MEMBERS, ...SIZE_MEMBERS].includes(property) && isAnchored(word);
    const isKeyword = SIZE_MEMBERS.includes(property) && (CONTENT_WORDS.has(word) || word === STRETCH || FIT_FUNCTION.test(word));
    return property === FIELD_SIZING || isAuto || isAnchor || isKeyword;
  });
}
