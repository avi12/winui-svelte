import { DerivedMap } from "#src/runtime/derived-map.js";

// What `position: sticky` lowers to: the one write the position group produces
// and the sticky group applies, apart from both so the position module carries
// nothing of how an element is pinned.

/** The `write` target of `position: sticky`. */
export const STICKY_TARGET = "sticky";

/** The distances in px from the edges of the scroll viewer an element holds at; null for `auto`. */
export interface StickyInsets {
  readonly top: number | null;
  readonly right: number | null;
  readonly bottom: number | null;
  readonly left: number | null;
}

// The write is a string, and the runtime that applies it is the one that lowered it.
const insetsByText = new DerivedMap<string, StickyInsets>();

/** The write value for the insets of a sticky element. */
export function writeSticky(insets: StickyInsets) {
  const text = JSON.stringify(insets);
  insetsByText.set(text, insets);
  return text;
}

/** The insets a `writeSticky` value stands for. */
export function readSticky(text: string) {
  return insetsByText.get(text) ?? null;
}
