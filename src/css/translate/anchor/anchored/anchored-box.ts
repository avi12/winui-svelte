// What a sheet says of an element placed by an anchor, as the one string its
// write carries: the build made every value one word (`anchor;...`) or a few
// numbers, so a window reads them back with two splits.

/** The properties a box is placed by. */
export const BOX_MEMBERS = [
  "top",
  "right",
  "bottom",
  "left",
  "width",
  "height",
  "min-width",
  "min-height",
  "max-width",
  "max-height",
  "margin-top",
  "margin-right",
  "margin-bottom",
  "margin-left",
  "align-self",
  "justify-self",
  "position-anchor",
  "position-area"
] as const;

/** One of the properties in `BOX_MEMBERS`. */
export type BoxMember = (typeof BOX_MEMBERS)[number];

/** The values of a box, by property. */
export type BoxValues = ReadonlyMap<string, string>;

/** What turns a box around when it does not fit (`flip-block`...), as the letters a fallback starts with. */
export const Flip = {
  BLOCK: "b",
  INLINE: "i",
  START: "s"
} as const;

/** One of the turns in `Flip`. */
export type Flip = (typeof Flip)[keyof typeof Flip];

/** Another place to try: how the box is turned, and the values that replace its own. */
export interface Fallback {
  readonly flips: readonly Flip[];
  readonly values: BoxValues;
}

/** When an element placed by an anchor is not shown (`position-visibility`). */
export const Visibility = {
  ALWAYS: "always",
  ANCHORS_VISIBLE: "anchors-visible",
  ANCHORS_VALID: "anchors-valid",
  NO_OVERFLOW: "no-overflow"
} as const;

/** One of the words in `Visibility`. */
export type Visibility = (typeof Visibility)[keyof typeof Visibility];

/** Which of the places that fit goes first (`position-try-order`), in the axis it names. */
export const TryOrder = {
  NORMAL: "normal",
  MOST_WIDTH: "most-width",
  MOST_HEIGHT: "most-height"
} as const;

/** One of the words in `TryOrder`. */
export type TryOrder = (typeof TryOrder)[keyof typeof TryOrder];

/** Everything a placed element's rules say. */
export interface AnchoredBox {
  readonly values: BoxValues;
  readonly fallbacks: readonly Fallback[];
  readonly order: TryOrder;
  readonly visibility: Visibility;
  /** Whether it stays within the window (`position: fixed`), not its canvas. */
  readonly isFixed: boolean;
}

const PAIR_SEPARATOR = "&";
const VALUE_SEPARATOR = "=";
const FALLBACK_SEPARATOR = ",";
const FLIP_SEPARATOR = "/";
const PART_SEPARATOR = "#";
const FIXED = "fixed";
const FLIPS: readonly Flip[] = Object.values(Flip);
const VISIBILITIES: readonly Visibility[] = Object.values(Visibility);
const ORDERS: readonly TryOrder[] = Object.values(TryOrder);

/** The values of a box as text. */
function writeValues(values: BoxValues) {
  return [...values].map(([property, value]) => `${property}${VALUE_SEPARATOR}${value}`).join(PAIR_SEPARATOR);
}

function readValues(text: string) {
  return new Map(text.split(PAIR_SEPARATOR).filter(pair => pair !== "").map(pair => {
    const separator = pair.indexOf(VALUE_SEPARATOR);
    return [pair.slice(0, separator), pair.slice(separator + 1)] as const;
  }));
}

/** A list of places to try as text, which `position-try-fallbacks` holds once the build has read it. */
export function writeFallbacks(fallbacks: readonly Fallback[]) {
  return fallbacks.map(({ flips, values }) => `${flips.join("")}${FLIP_SEPARATOR}${writeValues(values)}`).join(FALLBACK_SEPARATOR);
}

function readFallbacks(text: string) {
  return text.split(FALLBACK_SEPARATOR).filter(part => part !== "").map(part => {
    const [letters = "", ...values] = part.split(FLIP_SEPARATOR);
    return {
      flips: FLIPS.filter(flip => letters.includes(flip)),
      values: readValues(values.join(FLIP_SEPARATOR))
    } satisfies Fallback;
  });
}

/** The write value of a placed element. */
export function writeBox({ values, fallbacks, order, visibility, isFixed }: {
  values: BoxValues;
  /** The text of `writeFallbacks`. */
  fallbacks: string;
  order: string;
  visibility: string;
  isFixed: boolean;
}) {
  return [writeValues(values), fallbacks, order, visibility, isFixed ? FIXED : ""].join(PART_SEPARATOR);
}

/** The box a `writeBox` value stands for. */
export function readBox(text: string) {
  const [values = "", fallbacks = "", order = "", visibility = "", fixed = ""] = text.split(PART_SEPARATOR);
  return {
    values: readValues(values),
    fallbacks: readFallbacks(fallbacks),
    order: ORDERS.find(candidate => candidate === order) ?? TryOrder.NORMAL,
    visibility: VISIBILITIES.find(candidate => candidate === visibility) ?? Visibility.ANCHORS_VISIBLE,
    isFixed: fixed === FIXED
  } satisfies AnchoredBox;
}
