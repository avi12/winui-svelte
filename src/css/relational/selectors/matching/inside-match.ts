import type { TemplateElement } from "#src/css/relational/selectors/template-elements.js";
import { UnresolvableSelector } from "#src/css/relational/selectors/unresolvable.js";
import { type Ask, type Match, MatchKind, when, YES } from "./formula.ts";

// What `:has()` found inside an element, turned into what is asked of the
// element that holds it: an `{#if}` or an `{#each}` makes the found element come
// and go, which only the running window knows.

/** Whether the element is there whenever `container` is: no block or component of the app's between them. */
function isAlwaysInside({ element, container }: {
  element: TemplateElement;
  container: TemplateElement;
}) {
  let current = element;
  while (current !== container) {
    const { parent } = current;
    const isFixed = parent !== null && current.level === parent.childLevel && (parent === container || parent.tag !== null);
    if (!isFixed) {
      return false;
    }

    current = parent;
  }

  return true;
}

function alternative({ asks, found, container }: {
  asks: readonly Ask[];
  found: TemplateElement;
  container: TemplateElement;
}) {
  const loose = [...new Set([found, ...asks.map(({ source }) => source)])].filter(element => !isAlwaysInside({
    element,
    container
  }));
  // An element that comes and goes with the one around it says nothing more by being there
  const counted = loose.filter(element => asks.some(({ source }) => source === element) || !loose.some(other => other !== element && isAlwaysInside({
    element,
    container: other
  })));
  const [only, another] = counted;
  if (another !== undefined) {
    throw new UnresolvableSelector(`it asks two elements that come and go, <${only?.name ?? ""}> and <${another.name}>, about one ${"<"}${container.name}>: ask one of them, or set a class`);
  }

  const fixed = asks.filter(({ source }) => source !== only).map(ask => ({
    ...ask,
    within: container
  }) satisfies Ask);
  const own = asks.filter(({ source }) => source === only);
  const isNone = own.some(ask => ask.isNone);
  if (isNone) {
    throw new UnresolvableSelector(`:not(:has()) inside :has() is not answered for <${only?.name ?? ""}>, which comes and goes: set a class`);
  }

  return only === undefined ? fixed : [{
    source: only,
    within: container,
    tests: own.flatMap(({ tests }) => tests),
    isNone: false
  } satisfies Ask, ...fixed];
}

/** The match of `container` for an element found inside it that matches as `match` says. */
export function insideMatch({ found, match, container }: {
  found: TemplateElement;
  match: Match;
  container: TemplateElement;
}) {
  const isUndecided = match.kind === MatchKind.NEVER || match.kind === MatchKind.MAYBE;
  if (isUndecided) {
    return match;
  }

  const alternatives = (match.kind === MatchKind.WHEN ? match.alternatives : [[]]).map(asks => alternative({
    asks,
    found,
    container
  }));
  const isAlways = alternatives.some(asks => asks.length === 0);
  return isAlways ? YES : when(alternatives);
}
