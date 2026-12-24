import type { MediaCondition } from "./media.ts";
import { foldMath } from "#src/css/parse/math/expression/fold.js";

// The size terms of a query as closed bounds in px. `width < 400px` is the
// bound of the number just under 400, so the window compares two numbers and
// knows no operators.

/** A condition that asks nothing yet: what every other is made from. */
export const NO_BOUNDS = {
  minWidth: null,
  maxWidth: null,
  minHeight: null,
  maxHeight: null
} as const satisfies MediaCondition;

const RangeOperator = {
  LESS: "<",
  AT_MOST: "<=",
  MORE: ">",
  AT_LEAST: ">=",
  EQUAL: "="
} as const;

type RangeOperator = (typeof RangeOperator)[keyof typeof RangeOperator];

type Bounds = Pick<MediaCondition, "minWidth" | "maxWidth" | "minHeight" | "maxHeight">;

interface Limits {
  readonly min: number | null;
  readonly max: number | null;
}

const AMOUNT = /^(?<number>[+-]?\d*\.?\d+)px$|^[+-]?0$/iu;
const LIMITED = /^(?:(?<limit>min|max)-)?(?<axis>[a-z-]+)\s*(?::\s*(?<value>.+))?$/iu;
const COMPARISON = /\s*(<=|>=|<|>|=)\s*/u;
const MEDIA_TYPE = /^(?:only\s+)?(?:screen|all)\s+and\s+/iu;
const AND = /\s+and\s+/iu;
const PAIR_PARTS = 3;
const CHAIN_PARTS = 5;

const FLIPPED: ReadonlyMap<string, RangeOperator> = new Map<string, RangeOperator>([
  [RangeOperator.LESS, RangeOperator.MORE],
  [RangeOperator.AT_MOST, RangeOperator.AT_LEAST],
  [RangeOperator.MORE, RangeOperator.LESS],
  [RangeOperator.AT_LEAST, RangeOperator.AT_MOST],
  [RangeOperator.EQUAL, RangeOperator.EQUAL]
]);

// A width or a height, by the names a window and a container have for each (a line runs left to right).
const IS_WIDTH: ReadonlyMap<string, boolean> = new Map([
  ["width", true],
  ["inline-size", true],
  ["height", false],
  ["block-size", false]
]);

function nudged({ amount, direction }: {
  amount: number;
  direction: 1 | -1;
}) {
  return amount === 0 ? direction * Number.MIN_VALUE : amount * (1 + Math.sign(amount) * direction * Number.EPSILON);
}

function amountOf(text: string) {
  const match = AMOUNT.exec(foldMath(text.trim()));
  const isUnreadable = match === null;
  return isUnreadable ? null : Number(match.groups?.["number"] ?? 0);
}

function limitsOf({ operator, amount }: {
  operator: RangeOperator;
  amount: number;
}) {
  const limits: Record<RangeOperator, Limits> = {
    [RangeOperator.LESS]: {
      min: null,
      max: nudged({
        amount,
        direction: -1
      })
    },
    [RangeOperator.AT_MOST]: {
      min: null,
      max: amount
    },
    [RangeOperator.MORE]: {
      min: nudged({
        amount,
        direction: 1
      }),
      max: null
    },
    [RangeOperator.AT_LEAST]: {
      min: amount,
      max: null
    },
    [RangeOperator.EQUAL]: {
      min: amount,
      max: amount
    }
  };
  return limits[operator];
}

function boundsFor({ axis, operator, value }: {
  axis: string;
  operator: RangeOperator;
  value: string;
}) {
  const isWidth = IS_WIDTH.get(axis.trim().toLowerCase());
  const amount = amountOf(value);
  const isUnreadable = isWidth === undefined || amount === null;
  if (isUnreadable) {
    return null;
  }

  const { min, max } = limitsOf({
    operator,
    amount
  });
  return isWidth ? {
    ...NO_BOUNDS,
    minWidth: min,
    maxWidth: max
  } satisfies Bounds : {
    ...NO_BOUNDS,
    minHeight: min,
    maxHeight: max
  } satisfies Bounds;
}

function isOperator(text: string): text is RangeOperator {
  return FLIPPED.has(text);
}

function comparison({ parts, iName, iOperator, iValue }: {
  parts: readonly string[];
  iName: number;
  iOperator: number;
  iValue: number;
}) {
  const operator = parts[iOperator] ?? "";
  const isFlipped = iName > iValue;
  const written = isFlipped ? FLIPPED.get(operator) : operator;
  const isReadable = written !== undefined && isOperator(written);
  return isReadable ? boundsFor({
    axis: parts[iName] ?? "",
    operator: written,
    value: parts[iValue] ?? ""
  }) : null;
}

/** The two bounds together: the tighter of each. */
export function mergeBounds({ first, second }: {
  first: Bounds;
  second: Bounds;
}) {
  function tighter({ bounds, pick }: {
    bounds: readonly (number | null)[];
    pick: (...values: number[]) => number;
  }) {
    const known = bounds.filter(bound => bound !== null);
    return known.length === 0 ? null : pick(...known);
  }
  return {
    minWidth: tighter({
      bounds: [first.minWidth, second.minWidth],
      pick: Math.max
    }),
    maxWidth: tighter({
      bounds: [first.maxWidth, second.maxWidth],
      pick: Math.min
    }),
    minHeight: tighter({
      bounds: [first.minHeight, second.minHeight],
      pick: Math.max
    }),
    maxHeight: tighter({
      bounds: [first.maxHeight, second.maxHeight],
      pick: Math.min
    })
  } satisfies Bounds;
}

// `100px < width <= 200px`: both comparisons, about the name in the middle.
function chainBounds(parts: readonly string[]) {
  const low = comparison({
    parts,
    iName: 2,
    iOperator: 1,
    iValue: 0
  });
  const high = comparison({
    parts,
    iName: 2,
    iOperator: 3,
    iValue: 4
  });
  const isReadable = low !== null && high !== null;
  return isReadable ? mergeBounds({
    first: low,
    second: high
  }) : null;
}

/**
 * The bounds of one size feature, as it stands between its parentheses:
 * `min-width: 600px`, `width >= 600px`, `100px < width <= 200px`, `height` (is
 * there any); null for anything else.
 */
export function sizeBounds(text: string) {
  const parts = text.split(COMPARISON).map(part => part.trim());
  const isChain = parts.length === CHAIN_PARTS;
  if (isChain) {
    return chainBounds(parts);
  }

  const isPair = parts.length === PAIR_PARTS;
  if (isPair) {
    const isNameFirst = IS_WIDTH.has((parts[0] ?? "").toLowerCase());
    return comparison({
      parts,
      iName: isNameFirst ? 0 : 2,
      iOperator: 1,
      iValue: isNameFirst ? 2 : 0
    });
  }

  const { limit, axis = "", value } = LIMITED.exec(text.trim())?.groups ?? {};
  const operators = new Map<string | undefined, RangeOperator>([
    ["min", RangeOperator.AT_LEAST],
    ["max", RangeOperator.AT_MOST]
  ]);
  const isBoolean = value === undefined && limit === undefined;
  return boundsFor({
    axis,
    operator: isBoolean ? RangeOperator.MORE : operators.get(limit?.toLowerCase()) ?? RangeOperator.EQUAL,
    value: isBoolean ? "0" : value ?? ""
  });
}

/**
 * Reads `(min-width: 600px) and (max-width: 900px)` (and `(width >= 600px)`,
 * `(400px < width < 900px)`, and a leading `screen and`) into bounds; null when
 * the query asks about anything else. A bound given twice keeps the tighter one.
 */
export function parseMediaQuery(prelude: string) {
  let condition: Bounds = NO_BOUNDS;
  for (const text of prelude.trim().replace(MEDIA_TYPE, "").split(AND)) {
    const isParenthesized = text.startsWith("(") && text.endsWith(")");
    const bounds = isParenthesized ? sizeBounds(text.slice(1, -1)) : null;
    const isOther = bounds === null;
    if (isOther) {
      return null;
    }

    condition = mergeBounds({
      first: condition,
      second: bounds
    });
  }

  return condition;
}
