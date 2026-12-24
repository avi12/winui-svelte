import type { Reader } from "#src/css/parse/syntax/reader.js";

// The values of the scroll snap properties, as WinUI's snap points name them.

/** How firmly a scroll ends on a snap point. */
export const SnapStrictness = {
  MANDATORY: "mandatory",
  PROXIMITY: "proximity"
} as const;

/** One of the values in `SnapStrictness`. */
type SnapStrictness = (typeof SnapStrictness)[keyof typeof SnapStrictness];

const HORIZONTAL = "Horizontal";
const VERTICAL = "Vertical";
const NONE = "none";
const MAX_ALIGNS = 2;
const AXES = new Map([
  ["x", [HORIZONTAL]],
  ["inline", [HORIZONTAL]],
  ["y", [VERTICAL]],
  ["block", [VERTICAL]],
  ["both", [HORIZONTAL, VERTICAL]]
]);
const STRICTNESS: ReadonlyMap<string, SnapStrictness> = new Map(Object.values(SnapStrictness).map(value => [value, value]));
const ALIGNMENTS = new Map([["start", "Near"], ["center", "Center"], ["end", "Far"]]);

/** The keywords of `scroll-snap-stop`: whether a flick stops at every snap point. */
export const SNAP_STOPS = new Map([["normal", false], ["always", true]]);

/** `scroll-snap-type`: the directions that snap (`none` is no direction) and how firmly; null after an error. */
export function parseSnapType(reader: Reader) {
  const [first = "", second, ...rest] = reader.words.map(word => word.toLowerCase());
  const isNone = first === NONE && second === undefined;
  if (isNone) {
    return {
      axes: [],
      strictness: SnapStrictness.PROXIMITY
    };
  }

  const axes = AXES.get(first);
  const strictness = STRICTNESS.get(second ?? SnapStrictness.PROXIMITY);
  const isReadable = axes !== undefined && strictness !== undefined && rest.length === 0;
  return isReadable ? {
    axes,
    strictness
  } : reader.expected("none, or x, y, block, inline or both and then mandatory or proximity");
}

/** `scroll-snap-align`: the block alignment and then the inline one, as WinUI names them (`none` is null); null after an error. */
export function parseSnapAlign(reader: Reader) {
  const words = reader.words.map(word => word.toLowerCase());
  const [block = "", inline = block] = words;
  const isReadable = words.length <= MAX_ALIGNS && [block, inline].every(word => word === NONE || ALIGNMENTS.has(word));
  return isReadable ? {
    block: ALIGNMENTS.get(block) ?? null,
    inline: ALIGNMENTS.get(inline) ?? null
  } : reader.expected("one or two of none, start, center and end");
}
