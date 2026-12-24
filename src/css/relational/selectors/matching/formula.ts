import type { TemplateElement } from "#src/css/relational/selectors/template-elements.js";
import { UnresolvableSelector } from "#src/css/relational/selectors/unresolvable.js";
import type { PseudoState } from "#src/css/translate/types.js";

/** What a selector asks of one element in the running window: a state it is in, or a class it has. */
export type Test = {
  readonly isClass: false;
  readonly name: PseudoState;
  readonly isNot: boolean;
} | {
  readonly isClass: true;
  readonly name: string;
  readonly isNot: boolean;
};

/**
 * One thing only the running window knows: that `source` is there and passes
 * every test, or with `isNone` that no such element does. An `{#each}` makes
 * several of one source, so the ones that count are those inside `within`.
 */
export interface Ask {
  readonly source: TemplateElement;
  readonly within: TemplateElement;
  readonly tests: readonly Test[];
  readonly isNone: boolean;
}

/** Whether a selector matches, as far as the markup says. */
export const MatchKind = {
  YES: "yes",
  NEVER: "no",
  MAYBE: "maybe",
  WHEN: "when"
} as const;

/** Whether an element matches: yes, no, not knowable (with why), or when the window says so (any of the alternatives). */
export type Match =
  | {
    readonly kind: typeof MatchKind.YES;
  }
  | {
    readonly kind: typeof MatchKind.NEVER;
  }
  | {
    readonly kind: typeof MatchKind.MAYBE;
    readonly reason: string;
  }
  | {
    readonly kind: typeof MatchKind.WHEN;
    readonly alternatives: readonly (readonly Ask[])[];
  };

export const YES: Match = { kind: MatchKind.YES };

export const NO_MATCH: Match = { kind: MatchKind.NEVER };

const MOST_ALTERNATIVES = 64;

/** A match the markup does not decide. */
export function maybe(reason: string) {
  return {
    kind: MatchKind.MAYBE,
    reason
  } satisfies Match;
}

/** A match the window decides: every ask of one of the alternatives. */
export function when(alternatives: readonly (readonly Ask[])[]) {
  const isEndless = alternatives.length > MOST_ALTERNATIVES;
  if (isEndless) {
    throw new UnresolvableSelector("it depends on too many states at once: split its lists into selectors of their own");
  }

  return {
    kind: MatchKind.WHEN,
    alternatives
  } satisfies Match;
}

/** The match for a plain yes or no. */
export function matchOf(isMatch: boolean) {
  return isMatch ? YES : NO_MATCH;
}

type Conditional = Extract<Match, { kind: typeof MatchKind.WHEN }>;

// Joins matches: one of the settling kind is the answer, else one that cannot be known, else the conditions together.
function joined({ matches, settling, neutral, join }: {
  matches: readonly Match[];
  settling: Match;
  neutral: Match;
  join: (earlier: Conditional | null, match: Conditional) => Match;
}) {
  let result = neutral;
  for (const match of matches) {
    const isSettled = match.kind === settling.kind;
    if (isSettled) {
      return settling;
    }

    const isUnknown = match.kind === MatchKind.MAYBE;
    if (isUnknown) {
      result = result.kind === MatchKind.MAYBE ? result : match;
      continue;
    }

    const isConditional = match.kind === MatchKind.WHEN && result.kind !== MatchKind.MAYBE;
    if (isConditional) {
      result = join(result.kind === MatchKind.WHEN ? result : null, match);
    }
  }

  return result;
}

/** The match of every one of the parts: one no is no, else one that cannot be known is that. */
export function allOf(matches: readonly Match[]) {
  return joined({
    matches,
    settling: NO_MATCH,
    neutral: YES,
    join: (earlier, match) => when((earlier?.alternatives ?? [[]]).flatMap(first => match.alternatives.map(second => [...first, ...second])))
  });
}

/** The match of at least one of the parts: one yes is yes, else one that cannot be known is that. */
export function anyOf(matches: readonly Match[]) {
  return joined({
    matches,
    settling: YES,
    neutral: NO_MATCH,
    join: (earlier, match) => when([...earlier?.alternatives ?? [], ...match.alternatives])
  });
}

// One test of an element that is always there can be turned around; else no element may pass.
function opposite(ask: Ask) {
  const [test] = ask.tests;
  const isOwn = ask.source === ask.within && ask.tests.length === 1 && test !== undefined;
  return isOwn ? {
    ...ask,
    tests: [{
      ...test,
      isNot: !test.isNot
    }]
  } satisfies Ask : {
    ...ask,
    isNone: !ask.isNone
  } satisfies Ask;
}

/** The match of what does not match. */
export function negated(match: Match) {
  switch (match.kind) {
    case MatchKind.MAYBE:
      return match;
    case MatchKind.WHEN:
      return allOf(match.alternatives.map(asks => when(asks.map(ask => [opposite(ask)]))));
    default:
      return matchOf(match.kind === MatchKind.NEVER);
  }
}

/** The same match with each ask changed. */
export function mapAsks({ match, change }: {
  match: Match;
  change(ask: Ask): Ask;
}) {
  return match.kind === MatchKind.WHEN ? when(match.alternatives.map(asks => asks.map(change))) : match;
}
