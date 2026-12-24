import { parseLength, splitWords } from "#src/css/parse/math/values.js";
import { ElementType, OUTPUT_WRITE } from "#src/css/translate/engine/property-kit.js";
import type { GroupInput, PropertyGroup } from "#src/css/translate/engine/property-kit.js";
import type { Rule } from "#src/css/translate/types.js";
import { SIDES } from "#src/css/translate/layout/box-properties.js";

// `overflow: hidden` and `clip` on an element that is no scroll viewer: a
// UIElement.Clip of the padding box, which follows the element's size.

const OVERFLOW_X = "overflow-x";
const OVERFLOW_Y = "overflow-y";
const CLIP_MARGIN = "overflow-clip-margin";
const CONTAIN = "contain";
const HIDDEN = "hidden";
const CLIP = "clip";
const NONE = "none";
const CLIP_TARGET = "overflow-clip";
const CLIPPING: ReadonlySet<string> = new Set([HIDDEN, CLIP]);
const NO_LINE: ReadonlySet<string> = new Set([NONE, HIDDEN]);
// What a WinUI element does to its content already: it lays it out for itself, and has no counters to leak.
const ALWAYS_CONTAINED: ReadonlySet<string> = new Set([NONE, "layout", "style"]);
const PAINT_CONTAINED: ReadonlySet<string> = new Set(["paint", "content"]);
const BORDER_BOX = "border-box";
const PADDING_BOX = "padding-box";
const CONTENT_BOX = "content-box";
const BOXES: ReadonlySet<string> = new Set([BORDER_BOX, PADDING_BOX, CONTENT_BOX]);

/** The members the clip of an overflow is lowered from. */
const OVERFLOW_CLIP_MEMBERS = [OVERFLOW_X, OVERFLOW_Y, CLIP_MARGIN, CONTAIN];

/** How far inside the element's edges the clip is, in px; null for a side that is not clipped. */
export interface ClipInsets {
  readonly left: number | null;
  readonly top: number | null;
  readonly right: number | null;
  readonly bottom: number | null;
}

/** What a window does for a clipped overflow: the seam of the write handler, so it runs under `node --test`. */
export interface OverflowClipHost {
  /** Clips the control inside its edges as it changes size; returns what takes the clip off. */
  clip(input: {
    control: object;
    insets: ClipInsets;
  }): () => void;
}

const SEPARATOR = ",";

// The write is a string: the four insets, empty for a side with none.
function writeInsets({ left, top, right, bottom }: ClipInsets) {
  return [left, top, right, bottom].map(inset => inset ?? "").join(SEPARATOR);
}

function readInsets(value: string) {
  const [left = null, top = null, right = null, bottom = null] = value.split(SEPARATOR).map(text => text === "" ? null : Number(text));
  return {
    left,
    top,
    right,
    bottom
  } satisfies ClipInsets;
}

function wordOf({ input, member }: {
  input: GroupInput;
  member: string;
}) {
  return input.computed.get(member)?.value.trim().toLowerCase() ?? "";
}

function pixelsOf({ input, member }: {
  input: GroupInput;
  member: string;
}) {
  return parseLength(
           wordOf({
    input,
    member
  })
         ) ?? 0;
}

// `contain: paint` (and `content`) clips as `overflow: clip` does; the others are what a WinUI element is.
function isPaintContained(input: GroupInput) {
  const reader = input.readers.get(CONTAIN);
  const words = splitWords(
                  wordOf({
    input,
    member: CONTAIN
  })
                );
  const isKnown = words.every(word => ALWAYS_CONTAINED.has(word) || PAINT_CONTAINED.has(word));
  if (!isKnown) {
    reader?.expected("none, layout, style, paint or content");
  }

  return isKnown && words.some(word => PAINT_CONTAINED.has(word));
}

interface ClipMargin {
  readonly box: string;
  readonly pixels: number;
}

const NO_MARGIN: ClipMargin = {
  box: PADDING_BOX,
  pixels: 0
};

function clipMarginOf(input: GroupInput) {
  const reader = input.readers.get(CLIP_MARGIN);
  if (reader === undefined) {
    return NO_MARGIN;
  }

  const words = reader.words.map(word => word.toLowerCase());
  const box = words.find(word => BOXES.has(word));
  const [length, ...rest] = words.filter(word => !BOXES.has(word));
  const pixels = length === undefined ? 0 : parseLength(length);
  const isReadable = rest.length === 0 && pixels !== null && pixels >= 0;
  if (!isReadable) {
    reader.expected("a length of 0 or more in px, with content-box, padding-box or border-box");
    return NO_MARGIN;
  }

  return {
    box: box ?? PADDING_BOX,
    pixels
  } satisfies ClipMargin;
}

function insetOf({ input, side, margin }: {
  input: GroupInput;
  side: string;
  margin: ClipMargin;
}) {
  const isLineless = NO_LINE.has(
                       wordOf({
    input,
    member: "border-style"
  })
                     );
  const border = isLineless ? 0 : pixelsOf({
    input,
    member: `border-${side}-width`
  });
  const padding = pixelsOf({
    input,
    member: `padding-${side}`
  });
  const edges = new Map([[BORDER_BOX, 0], [PADDING_BOX, border], [CONTENT_BOX, border + padding]]);
  return (edges.get(margin.box) ?? 0) - margin.pixels;
}

// The axes an element clips on, and whether its clip margin counts: as in CSS,
// only `clip` has one, and `hidden` clips at the padding box.
function clippedAxes(input: GroupInput) {
  const isContained = isPaintContained(input);
  const words = [OVERFLOW_X, OVERFLOW_Y].map(member => wordOf({
    input,
    member
  }) ?? "");
  const isScroller = input.options.elementType === ElementType.SCROLL_VIEWER;
  const [isHorizontal = false, isVertical = false] = words.map(word => !isScroller && (isContained || CLIPPING.has(word)));
  return {
    isHorizontal,
    isVertical,
    isMarginRead: isContained || words.includes(CLIP)
  };
}

function lowerOverflowClip(input: GroupInput) {
  const margin = clipMarginOf(input);
  const { isHorizontal, isVertical, isMarginRead } = clippedAxes(input);
  const isClipping = isHorizontal || isVertical;
  if (!isClipping) {
    input.readers.get(CLIP_MARGIN)?.warn("overflow-clip-margin does nothing without overflow: clip");
    return [];
  }

  const [top, right, bottom, left] = SIDES.map(side => insetOf({
    input,
    side,
    margin: isMarginRead ? margin : NO_MARGIN
  }));
  return [{
    kind: OUTPUT_WRITE,
    target: CLIP_TARGET,
    value: writeInsets({
      left: isHorizontal ? left ?? 0 : null,
      top: isVertical ? top ?? 0 : null,
      right: isHorizontal ? right ?? 0 : null,
      bottom: isVertical ? bottom ?? 0 : null
    })
  } as const];
}

/** The group that clips what overflows an element; `host` is the window's, which the build has none of. */
export function overflowClipGroups(host?: OverflowClipHost) {
  return [{
    members: OVERFLOW_CLIP_MEMBERS,
    lower: lowerOverflowClip,
    writes: {
      [CLIP_TARGET]: ({ control, value }) => host?.clip({
        control,
        insets: readInsets(value)
      }) ?? null
    }
  }] satisfies PropertyGroup[];
}

/** Whether a rule clips an overflow on something that may be no scroll viewer. */
export function usesOverflowClip(rule: Rule) {
  const isScroller = rule.elementType === ElementType.SCROLL_VIEWER;
  return !isScroller && rule.declarations.some(({ property, value }) => {
    const word = value.trim().toLowerCase();
    const isClipping = CLIPPING.has(word) || word === "";
    const isOwn = property === CLIP_MARGIN || property === CONTAIN;
    return isOwn || (OVERFLOW_CLIP_MEMBERS.includes(property) && isClipping);
  });
}
