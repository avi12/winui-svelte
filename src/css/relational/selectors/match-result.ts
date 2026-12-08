/** Whether a selector matches. */
export const MatchKind = {
  YES: "yes",
  NEVER: "no",
  MAYBE: "maybe"
} as const;

/** Whether a selector matches. */
type MatchKind = (typeof MatchKind)[keyof typeof MatchKind];

/** Whether an element matches: yes, no, or not knowable from the markup (with why). */
export type Match =
  | {
    kind: typeof MatchKind.YES;
  }
  | {
    kind: typeof MatchKind.NEVER;
  }
  | {
    kind: typeof MatchKind.MAYBE;
    reason: string;
  };

export const YES: Match = { kind: MatchKind.YES };

export const NO_MATCH: Match = { kind: MatchKind.NEVER };

const RADIX = 10;

const OFFSET_GROUP = 3;

const NTH_PATTERN = /^\s*([+-]?\d*)n\s*(?:([+-])\s*(\d+))?\s*$/iu;

const PLAIN_NUMBER = /^\s*\d+\s*$/u;

const KEYWORD_NTH = new Map([
  ["odd", {
    step: 2,
    offset: 1
  }],
  ["even", {
    step: 2,
    offset: 0
  }]
]);

/** A match that depends on a state or a query. */
export function maybe(reason: string) {
  return {
    kind: MatchKind.MAYBE,
    reason
  } satisfies Match;
}

// Every match must hold: one no is no, else one maybe is maybe.
/** The match of every one of the parts. */
export function allOf(matches: readonly Match[]) {
  let result: Match = YES;
  for (const match of matches) {
    const isNo = match.kind === MatchKind.NEVER;
    if (isNo) {
      return NO_MATCH;
    }

    const isUncertain = match.kind === MatchKind.MAYBE && result.kind === MatchKind.YES;
    if (isUncertain) {
      result = match;
    }
  }

  return result;
}

// One match is enough: one yes is yes, else one maybe is maybe.
/** The match of at least one of the parts. */
export function anyOf(matches: readonly Match[]) {
  let result: Match = NO_MATCH;
  for (const match of matches) {
    const isYes = match.kind === MatchKind.YES;
    if (isYes) {
      return YES;
    }

    const isUncertain = match.kind === MatchKind.MAYBE && result.kind === MatchKind.NEVER;
    if (isUncertain) {
      result = match;
    }
  }

  return result;
}

/** The match for a plain yes or no. */
export function matchOf(isMatch: boolean) {
  return isMatch ? YES : NO_MATCH;
}

function stepOf(raw: string) {
  const isImplicit = raw === "" || raw === "+";
  if (isImplicit) {
    return 1;
  }

  return raw === "-" ? -1 : Number.parseInt(raw, RADIX);
}

// `an+b`, `odd`, `even` or a number: the step and offset, or null for anything else.
/** Reads the argument of an nth-child selector. */
export function parseNth(argument: string) {
  const keyword = KEYWORD_NTH.get(argument.trim().toLowerCase());
  const isKeyword = keyword !== undefined;
  if (isKeyword) {
    return keyword;
  }

  const isPlain = PLAIN_NUMBER.test(argument);
  if (isPlain) {
    return {
      step: 0,
      offset: Number.parseInt(argument, RADIX)
    };
  }

  const match = NTH_PATTERN.exec(argument);
  const isMatchMissing = match === null;
  if (isMatchMissing) {
    return null;
  }

  const sign = match[2] === "-" ? -1 : 1;
  return {
    step: stepOf(match[1] ?? ""),
    offset: sign * Number.parseInt(match[OFFSET_GROUP] ?? "0", RADIX)
  };
}

/** Whether a position satisfies an nth formula. */
export function isNthPosition({ position, step, offset }: {
  position: number;
  step: number;
  offset: number;
}) {
  const distance = position - offset;
  const isFixed = step === 0;
  if (isFixed) {
    return distance === 0;
  }

  const index = distance / step;
  return index >= 0 && Number.isInteger(index);
}
