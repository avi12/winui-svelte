import { parseLength } from "#src/css/parse/math/values.js";

/**
 * How a length measured from an anchor starts once the build has read it
 * (`anchor(--menu bottom)` is `anchor;0;--menu|e|1|1|`): one word with no
 * parenthesis, which every group that takes lengths leaves to the anchored one.
 */
export const ANCHOR_WORD = "anchor;";

/** What a term of an anchored length is measured by. */
export const AnchorUnit = {
  /** A point between the anchor's near edge (0) and its far one (1), on the axis of the property. */
  EDGE: "e",
  WIDTH: "w",
  HEIGHT: "h"
} as const;

/** One of the units in `AnchorUnit`. */
export type AnchorUnit = (typeof AnchorUnit)[keyof typeof AnchorUnit];

/** One `anchor()` or `anchor-size()` of a length. */
export interface AnchorTerm {
  /** The anchor's name; empty for the element's own (`position-anchor`). */
  readonly anchor: string;
  readonly unit: AnchorUnit;
  /** Where between the edges, for `EDGE`. */
  readonly fraction: number;
  /** What the length multiplies the term by. */
  readonly factor: number;
  /** The px it is without the anchor, or null for none. */
  readonly fallback: number | null;
}

/** A length that is a sum: px, and what the anchors add. */
export interface AnchorLength {
  readonly pixels: number;
  readonly terms: readonly AnchorTerm[];
}

const TERM_SEPARATOR = ";";
const FIELD_SEPARATOR = "|";
const UNITS: readonly AnchorUnit[] = Object.values(AnchorUnit);

/** The word that stands for an anchored length in a sheet's data. */
export function writeAnchorLength({ pixels, terms }: AnchorLength) {
  const written = terms.map(({ anchor, unit, fraction, factor, fallback }) => (
    [anchor, unit, fraction, factor, fallback ?? ""].join(FIELD_SEPARATOR)
  ));
  return `${ANCHOR_WORD}${[pixels, ...written].join(TERM_SEPARATOR)}`;
}

/** The length a word stands for: px, or one `writeAnchorLength` wrote; null for any other word. */
export function readAnchorLength(word: string) {
  const isAnchored = word.startsWith(ANCHOR_WORD);
  if (!isAnchored) {
    const pixels = parseLength(word);
    return pixels === null ? null : {
      pixels,
      terms: []
    } satisfies AnchorLength;
  }

  const [pixels = "0", ...terms] = word.slice(ANCHOR_WORD.length).split(TERM_SEPARATOR);
  return {
    pixels: Number(pixels),
    terms: terms.map(term => {
      const [anchor = "", unit = "", fraction = "0", factor = "1", fallback = ""] = term.split(FIELD_SEPARATOR);
      return {
        anchor,
        unit: UNITS.find(candidate => candidate === unit) ?? AnchorUnit.EDGE,
        fraction: Number(fraction),
        factor: Number(factor),
        fallback: fallback === "" ? null : Number(fallback)
      } satisfies AnchorTerm;
    })
  } satisfies AnchorLength;
}
