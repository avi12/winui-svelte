import type { MediaCondition } from "./media.ts";
import { mergeBounds, NO_BOUNDS } from "./media-bounds.ts";

// Conditions joined: the one inside another at-rule, the ones `and` and `or`
// hold together, and the one `not` turns.

// The bounds of a window or of one container, and nothing else.
function isSizeOnly({ minWidth: _minWidth, maxWidth: _maxWidth, minHeight: _minHeight, maxHeight: _maxHeight, container: _container, ...rest }: MediaCondition) {
  return Object.keys(rest).length === 0;
}

/** Both conditions: what a rule in one at-rule inside another is under. */
export function combineBoth({ first, second }: {
  first: MediaCondition | null;
  second: MediaCondition | null;
}) {
  const isEitherMissing = first === null || second === null;
  if (isEitherMissing) {
    return first ?? second;
  }

  const isOneSize = isSizeOnly(first) && isSizeOnly(second) && first.container === second.container;
  if (isOneSize) {
    return {
      ...mergeBounds({
        first,
        second
      }),
      ...first.container === undefined ? {} : { container: first.container }
    } satisfies MediaCondition;
  }

  return {
    ...first,
    every: [...first.every ?? [], second]
  } satisfies MediaCondition;
}

/** Every one of the conditions. */
export function combineAll(conditions: readonly MediaCondition[]) {
  let combined: MediaCondition | null = null;
  for (const condition of conditions) {
    combined = combineBoth({
      first: combined,
      second: condition
    });
  }

  return combined ?? NO_BOUNDS;
}

/** Any one of the conditions. */
export function combineAny(conditions: readonly MediaCondition[]) {
  const [first] = conditions;
  const isSingle = conditions.length === 1 && first !== undefined;
  return isSingle ? first : {
    ...NO_BOUNDS,
    some: conditions
  } satisfies MediaCondition;
}

/** The opposite of a condition. */
export function negated(condition: MediaCondition) {
  return {
    ...NO_BOUNDS,
    not: condition
  } satisfies MediaCondition;
}

/**
 * A condition and a query of the environment, for the copy of a rule the build
 * adds under one (`prefers-reduced-motion`, `prefers-color-scheme`).
 */
export function withQuery({ media, query }: {
  media: MediaCondition | undefined;
  query: string;
}) {
  const isUnconditional = media === undefined;
  if (isUnconditional) {
    return {
      ...NO_BOUNDS,
      query
    } satisfies MediaCondition;
  }

  const { minWidth, maxWidth, minHeight, maxHeight, query: own, ...rest } = media;
  const isPlain = Object.keys(rest).length === 0 && own?.includes(",") !== true;
  return isPlain ? {
    minWidth,
    maxWidth,
    minHeight,
    maxHeight,
    query: own === undefined ? query : `${own} and ${query}`
  } satisfies MediaCondition : {
    ...NO_BOUNDS,
    query,
    every: [media]
  } satisfies MediaCondition;
}
