// What `flex-wrap` on a <canvas> lowers to: the one write the wrap group
// produces and the host applies, apart from both so a window carries neither
// until a sheet wraps.

/** The `write` target of a wrapping canvas. */
export const WRAP_TARGET = "wrap";

/** The `flex-direction` a canvas wraps along. */
export const WrapDirection = {
  ROW: "row",
  COLUMN: "column"
} as const;

/** A value of `WrapDirection`. */
export type WrapDirection = typeof WrapDirection[keyof typeof WrapDirection];

/** How a wrapping canvas lays its children out; the gaps are in px. */
export interface Wrap {
  readonly direction: WrapDirection;
  readonly rowGap: number;
  readonly columnGap: number;
}

// The write is a string, and the runtime that applies it is the one that lowered it.
const wrapsByText = new Map<string, Wrap>();

/** The write value of a wrapping canvas. */
export function writeWrap(wrap: Wrap) {
  const text = JSON.stringify(wrap);
  wrapsByText.set(text, wrap);
  return text;
}

/** The wrap a `writeWrap` value stands for. */
export function readWrap(text: string) {
  return wrapsByText.get(text) ?? null;
}
