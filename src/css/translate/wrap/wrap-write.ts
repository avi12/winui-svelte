import { DerivedMap } from "#src/runtime/derived-map.js";

// What `flex-wrap` on a <canvas> lowers to: the writes the wrap group
// produces and the host applies, apart from both so a window carries neither
// until a sheet wraps.

/** The `write` target of a wrapping canvas. */
export const WRAP_TARGET = "wrap";

/** The axis a canvas wraps along. */
export const WrapDirection = {
  ROW: "row",
  COLUMN: "column"
} as const;

/** A value of `WrapDirection`. */
export type WrapDirection = typeof WrapDirection[keyof typeof WrapDirection];

/**
 * Where an item sits across its line. `FLEX_START` and `FLEX_END` follow
 * `wrap-reverse`; `START` and `END` are the top (left) and bottom (right).
 * The numbers are what a child carries, above an attached property's default.
 */
export const WrapAlign = {
  FLEX_START: 2,
  CENTER: 3,
  FLEX_END: 4,
  START: 5,
  END: 6
} as const;

/** A value of `WrapAlign`. */
export type WrapAlign = typeof WrapAlign[keyof typeof WrapAlign];

/** How free space is shared out along an axis: the values of `justify-content` and `align-content`. */
export const WrapSpread = {
  FLEX_START: "flex-start",
  FLEX_END: "flex-end",
  START: "start",
  END: "end",
  CENTER: "center",
  BETWEEN: "space-between",
  AROUND: "space-around",
  EVENLY: "space-evenly",
  STRETCH: "stretch"
} as const;

/** A value of `WrapSpread`. */
export type WrapSpread = typeof WrapSpread[keyof typeof WrapSpread];

/** How a wrapping canvas lays its children out; the gaps are in px. */
export interface Wrap {
  readonly direction: WrapDirection;
  /** `row-reverse` or `column-reverse`. */
  readonly isReversed: boolean;
  /** `wrap-reverse`. */
  readonly isCrossReversed: boolean;
  readonly justify: WrapSpread;
  readonly alignItems: WrapAlign;
  readonly alignContent: WrapSpread;
  readonly rowGap: number;
  readonly columnGap: number;
}

// The write is a string, and the runtime that applies it is the one that lowered it.
const wrapsByText = new DerivedMap<string, Wrap>();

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
