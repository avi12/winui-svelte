import { NORMAL } from "./text-properties.ts";
import { setter } from "#src/css/translate/engine/property-kit.js";
import type { GroupInput, Output, PropertyGroup } from "#src/css/translate/engine/property-kit.js";

/** The property that says which sides of a text are trimmed. */
export const TEXT_BOX_TRIM = "text-box-trim";

/** The property that says to which edge of its letters. */
export const TEXT_BOX_EDGE = "text-box-edge";

interface TrimmedSides {
  readonly isStart: boolean;
  readonly isEnd: boolean;
}

/** `text-box-trim`: the sides each keyword trims. */
export const TEXT_BOX_TRIMS: ReadonlyMap<string, TrimmedSides> = new Map([
  ["none", {
    isStart: false,
    isEnd: false
  }],
  ["trim-start", {
    isStart: true,
    isEnd: false
  }],
  ["trim-end", {
    isStart: false,
    isEnd: true
  }],
  ["trim-both", {
    isStart: true,
    isEnd: true
  }]
]);

// `text-box-edge`: whether each word is the edge of the capitals at the top or of the baseline at the bottom, or the line's own.
const OVER_EDGES: ReadonlyMap<string, boolean> = new Map([["text", false], ["cap", true]]);
const UNDER_EDGES: ReadonlyMap<string, boolean> = new Map([["text", false], ["alphabetic", true]]);
const AUTO_EDGES: readonly string[] = ["text", "text"];

// WinUI's TextLineBounds, by the sides it cuts to the letters: the top to the capitals, the bottom to the baseline.
const LINE_BOUNDS: readonly (TrimmedSides & {
  readonly bounds: string;
})[] = [
  {
    isStart: false,
    isEnd: false,
    bounds: "Full"
  },
  {
    isStart: true,
    isEnd: false,
    bounds: "TrimToCapHeight"
  },
  {
    isStart: false,
    isEnd: true,
    bounds: "TrimToBaseline"
  },
  {
    isStart: true,
    isEnd: true,
    bounds: "Tight"
  }
];

// The edges of `text-box-edge`, as whether each is one WinUI trims to: `auto` is the line's own, and one word leaves the bottom as it is.
function edgesOf(input: GroupInput) {
  const reader = input.readers.get(TEXT_BOX_EDGE);
  const written = reader?.words.map(word => word.toLowerCase()) ?? [];
  const isAuto = written.length === 0 || (written.length === 1 && written[0] === "auto");
  const [over = "", under = "text", ...rest] = isAuto ? AUTO_EDGES : written;
  const isOverCut = OVER_EDGES.get(over);
  const isUnderCut = UNDER_EDGES.get(under);
  const isReadable = isOverCut !== undefined && isUnderCut !== undefined && rest.length === 0;
  if (isReadable) {
    return {
      isStart: isOverCut,
      isEnd: isUnderCut
    } satisfies TrimmedSides;
  }

  reader?.expected("auto, or text or cap and then text or alphabetic");
  return null;
}

function trimOf(input: GroupInput) {
  const reader = input.readers.get(TEXT_BOX_TRIM);
  const word = reader?.single() ?? "none";
  const sides = TEXT_BOX_TRIMS.get(word.toLowerCase());
  const isUnknown = sides === undefined;
  if (isUnknown) {
    reader?.expected(`one of ${[...TEXT_BOX_TRIMS.keys()].join(", ")}`);
  }

  return sides ?? null;
}

// What keeps the trim from showing as CSS has it: a line of a set height is
// not trimmed whatever TextLineBounds says (measured on a TextBlock in each
// LineStackingStrategy), and each of several lines is, so they touch.
function limitOf(input: GroupInput) {
  const height = input.computed.get("line-height")?.value.trim().toLowerCase() ?? NORMAL;
  const isSetHeight = height !== NORMAL;
  if (isSetHeight) {
    return `only lines of normal height, so line-height: ${height} keeps them whole`;
  }

  const isWrapping = input.computed.get("text-wrap")?.value.trim().toLowerCase() === "wrap";
  return isWrapping ? "each line of a text, so the lines of one that wraps touch: keep it to one line" : null;
}

function lowerTextBox(input: GroupInput) {
  const trim = trimOf(input);
  const edges = edgesOf(input);
  const isReadable = trim !== null && edges !== null;
  if (!isReadable) {
    return [];
  }

  const isStart = trim.isStart && edges.isStart;
  const isEnd = trim.isEnd && edges.isEnd;
  const isTrimmed = trim.isStart || trim.isEnd;
  const limit = isTrimmed ? limitOf(input) : null;
  const isLimited = limit !== null;
  if (isLimited) {
    input.readers.get(TEXT_BOX_TRIM)?.warn(`${TEXT_BOX_TRIM}: WinUI trims ${limit}`);
  }

  return LINE_BOUNDS
    .filter(sides => sides.isStart === isStart && sides.isEnd === isEnd)
    .map(({ bounds }) => setter({
      property: "TextLineBounds",
      value: bounds
    })) satisfies Output[];
}

/** `text-box-trim` and `text-box-edge`, as a text block's TextLineBounds. */
export const textBox = {
  members: [TEXT_BOX_TRIM, TEXT_BOX_EDGE],
  lower: lowerTextBox
} satisfies PropertyGroup;
