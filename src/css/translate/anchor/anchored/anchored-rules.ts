import { Flip } from "./anchored-box.ts";
import type { BoxValues, Fallback } from "./anchored-box.ts";

// A placed box's rules by axis, and how the flips of `position-try-fallbacks` turn them.

const NONE = "none";
const AXIS_LINES = 2;

/** The last of the four lines of `position-area`: the far edge of the canvas. */
export const LAST_LINE = 3;

/** One axis of a box's rules. A flip turns it around (`isMirrored`) or trades it for the other (`isTraded`). */
export interface AxisRules {
  readonly near: string | undefined;
  readonly far: string | undefined;
  readonly size: string | undefined;
  readonly min: string | undefined;
  readonly max: string | undefined;
  readonly nearMargin: string | undefined;
  readonly farMargin: string | undefined;
  readonly self: string | undefined;
  readonly lines: readonly [number, number] | null;
  readonly isMirrored: boolean;
  readonly isTraded: boolean;
}

/** A box's rules, and the anchor they are about when they name none. */
export interface Rules {
  readonly horizontal: AxisRules;
  readonly vertical: AxisRules;
  readonly anchor: string;
}

function linesOf({ values, isVertical }: {
  values: BoxValues;
  isVertical: boolean;
}) {
  const lines = (values.get("position-area") ?? NONE).split(" ").map(Number);
  const [from = 0, to = 0] = lines.slice(isVertical ? 0 : AXIS_LINES);
  return to > from ? [from, to] as const : null;
}

/** The rules a box is written with. */
export function rulesOf(values: BoxValues) {
  function axis(isVertical: boolean) {
    const [near, far, size, self] = isVertical ? ["top", "bottom", "height", "align-self"] : ["left", "right", "width", "justify-self"];
    return {
      near: values.get(near ?? ""),
      far: values.get(far ?? ""),
      size: values.get(size ?? ""),
      min: values.get(`min-${size}`),
      max: values.get(`max-${size}`),
      nearMargin: values.get(`margin-${near}`),
      farMargin: values.get(`margin-${far}`),
      self: values.get(self ?? ""),
      lines: linesOf({
        values,
        isVertical
      }),
      isMirrored: false,
      isTraded: false
    } satisfies AxisRules;
  }

  return {
    horizontal: axis(false),
    vertical: axis(true),
    anchor: values.get("position-anchor") ?? ""
  } satisfies Rules;
}

function mirrored(rules: AxisRules) {
  const { lines } = rules;
  return {
    ...rules,
    near: rules.far,
    far: rules.near,
    nearMargin: rules.farMargin,
    farMargin: rules.nearMargin,
    lines: lines === null ? null : [LAST_LINE - lines[1], LAST_LINE - lines[0]] as const,
    isMirrored: !rules.isMirrored
  } satisfies AxisRules;
}

function traded(rules: AxisRules) {
  return {
    ...rules,
    isTraded: !rules.isTraded
  } satisfies AxisRules;
}

function turned({ rules, flip }: {
  rules: Rules;
  flip: Flip;
}) {
  switch (flip) {
    case Flip.BLOCK:
      return {
        ...rules,
        vertical: mirrored(rules.vertical)
      } satisfies Rules;
    case Flip.INLINE:
      return {
        ...rules,
        horizontal: mirrored(rules.horizontal)
      } satisfies Rules;
    default:
      return {
        ...rules,
        horizontal: traded(rules.vertical),
        vertical: traded(rules.horizontal)
      } satisfies Rules;
  }
}

/** The rules of another place: the values that replace its own, then the turns. */
export function alternative({ values, fallback }: {
  values: BoxValues;
  fallback: Fallback;
}) {
  let rules: Rules = rulesOf(new Map([...values, ...fallback.values]));
  for (const flip of fallback.flips) {
    rules = turned({
      rules,
      flip
    });
  }

  return rules;
}
