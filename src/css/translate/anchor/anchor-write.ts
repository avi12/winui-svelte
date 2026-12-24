import { DerivedMap } from "#src/runtime/derived-map.js";

// What `right` and `bottom` on a canvas lower to: the one write the position
// group produces and the anchor group applies, apart from both so the position
// module carries nothing of how an element is placed.

/** The `write` target of an element held to the right or bottom edge of a canvas. */
export const ANCHOR_TARGET = "anchor";

/** The offsets in px of an absolute element (null for `auto`), and which sizes its rule declares. */
export interface Anchor {
  readonly top: number | null;
  readonly right: number | null;
  readonly bottom: number | null;
  readonly left: number | null;
  readonly hasWidth: boolean;
  readonly hasHeight: boolean;
  /** The sides whose margin is `auto`; absent for none. */
  readonly autoMargins?: readonly string[];
}

// The write is a string, and the runtime that applies it is the one that lowered it.
const anchorsByText = new DerivedMap<string, Anchor>();

/** The write value for an anchored element. */
export function writeAnchor(anchor: Anchor) {
  const text = JSON.stringify(anchor);
  anchorsByText.set(text, anchor);
  return text;
}

/** The anchor a `writeAnchor` value stands for. */
export function readAnchor(text: string) {
  return anchorsByText.get(text) ?? null;
}
