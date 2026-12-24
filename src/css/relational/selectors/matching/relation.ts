import { Combinator } from "#src/css/parse/selectors/complex-selector.js";
import type { Level, TemplateElement } from "#src/css/relational/selectors/template-elements.js";
import { UnresolvableSelector } from "#src/css/relational/selectors/unresolvable.js";
import { allOf, anyOf, mapAsks, type Match, MatchKind, maybe, NO_MATCH, YES } from "./formula.ts";
import { computedMatch } from "./repeated.ts";

/** The elements the compounds so far match, each with how sure that is. */
export type Earlier = ReadonlyMap<TemplateElement, Match>;

interface Related {
  readonly element: TemplateElement;
  readonly combinator: Combinator | null;
  readonly earlier: Earlier;
}

function ancestorsOf(element: TemplateElement) {
  const ancestors: TemplateElement[] = [];
  for (let ancestor = element.parent; ancestor !== null; ancestor = ancestor.parent) {
    ancestors.push(ancestor);
  }

  return ancestors;
}

// What is asked of a sibling is found through the parent of both.
function throughParent({ match, element, level }: {
  match: Match;
  element: TemplateElement;
  /** The level the sibling is in. */
  level: Level;
}) {
  const isUnconditional = match.kind !== MatchKind.WHEN;
  if (isUnconditional) {
    return match;
  }

  const { parent, name } = element;
  if (level.isRepeated) {
    throw new UnresolvableSelector(`<${name}> and its sibling are written once for each item, so which of them belong together cannot be told: put the two in an element of their own in each item`);
  }

  if (parent === null) {
    throw new UnresolvableSelector(`<${name}> is at the root of the component or of a snippet, so the element that holds it and its siblings is not known: put them in an element of their own`);
  }

  return mapAsks({
    match,
    change(ask) {
      const isSibling = ask.within.parent === parent;
      return isSibling ? {
        ...ask,
        within: parent
      } : ask;
    }
  });
}

// Whether an element before this one that a block or the surroundings hide may be one of the earlier.
function hasHiddenBefore({ element, earlier, before }: {
  element: TemplateElement;
  earlier: Earlier;
  before: readonly TemplateElement[];
}) {
  const { items, isRepeated } = element.level;
  return [...earlier.keys()].some(candidate => {
    const isKnown = before.includes(candidate) || (items.includes(candidate) && !isRepeated);
    return candidate.parent === element.parent && !isKnown;
  });
}

const OPEN_REASON = "has siblings that depend on an {#if}, an {#each}, a component or a snippet, so what is next to it is not fixed: give it a class";

interface Preceding {
  /** What stands before a place, in order; null for what a block or other markup may put there. */
  readonly items: readonly (TemplateElement | null)[];
  /** Whether nothing else stands before them. */
  readonly isWhole: boolean;
}

// What stands before a place: in its level, and before the block that level is in unless the block repeats it.
function precedingOf({ level, place }: {
  level: Level;
  place: number;
}) {
  const own = level.items.slice(0, place);
  const { outer, isWhole, isRepeated } = level;
  const isOnce = outer !== null && isRepeated === outer.level.isRepeated;
  if (!isOnce) {
    return {
      items: own,
      isWhole
    } satisfies Preceding;
  }

  const around: Preceding = precedingOf(outer);
  return {
    items: [...around.items, ...own],
    isWhole: around.isWhole
  } satisfies Preceding;
}

// What stands before the first element of an {#each}'s items: the last of the item before, or what is before the list.
function beforeItems({ element, earlier, combinator }: Related) {
  const { items, each, outer } = element.level;
  const isNext = combinator === Combinator.NEXT_SIBLING;
  const index = items.indexOf(element);
  const isInside = each === null || outer === null || (isNext && index > 0);
  if (isInside) {
    return null;
  }

  const previousItem = isNext ? items.slice(-1) : items;
  const around = precedingOf(outer);
  const beforeList = isNext ? around.items.slice(-1) : around.items;
  const isHidden = [...previousItem, ...beforeList].includes(null) || !around.isWhole;
  function matchedIn(candidates: readonly (TemplateElement | null)[]) {
    return anyOf(candidates.filter(candidate => candidate !== null).map(candidate => earlier.get(candidate) ?? NO_MATCH));
  }
  const fromItem = matchedIn(previousItem);
  const isSettled = fromItem.kind === MatchKind.YES || fromItem.kind === MatchKind.NEVER;
  const isOpen = isHidden || !isSettled;
  if (isOpen) {
    const isAsked = [...earlier.keys()].some(({ parent }) => parent === element.parent);
    return isAsked ? maybe(`<${element.name}> ${OPEN_REASON}`) : NO_MATCH;
  }

  const fromList = throughParent({
    match: matchedIn(beforeList),
    element,
    level: outer.level
  });
  return anyOf([
    allOf([fromItem, computedMatch({
      element,
      expression: `${each.index} > 0`
    })]),
    isNext ? allOf([fromList, computedMatch({
      element,
      expression: `${each.index} === 0`
    })]) : fromList
  ]);
}

function siblingRelation({ element, combinator, earlier }: Related) {
  const { level } = element;
  const { items: preceding, isWhole } = precedingOf({
    level,
    place: level.items.indexOf(element)
  });
  const isNext = combinator === Combinator.NEXT_SIBLING;
  const nearest = isNext ? preceding.slice(-1) : preceding;
  const before = nearest.filter(item => item !== null);
  const match = throughParent({
    match: anyOf(before.map(candidate => earlier.get(candidate) ?? NO_MATCH)),
    element,
    level
  });
  const fromItems = beforeItems({
    element,
    combinator,
    earlier
  });
  const isInItems = fromItems !== null;
  if (isInItems) {
    return anyOf([match, fromItems]);
  }

  const isHiding = nearest.length !== before.length || (!isWhole && (!isNext || nearest.length === 0));
  const isOpen = match.kind !== MatchKind.YES && isHiding && hasHiddenBefore({
    element,
    earlier,
    before
  });
  return isOpen ? maybe(`<${element.name}> ${OPEN_REASON}`) : match;
}

/** How well the elements the selector matched so far relate to this one. */
export function relationMatch({ element, combinator, earlier }: Related) {
  const { parent } = element;
  switch (combinator) {
    case Combinator.CHILD:
      return parent === null ? NO_MATCH : earlier.get(parent) ?? NO_MATCH;
    case Combinator.DESCENDANT:
      return anyOf(ancestorsOf(element).map(ancestor => earlier.get(ancestor) ?? NO_MATCH));
    case null:
      return YES;
    default:
      return siblingRelation({
        element,
        combinator,
        earlier
      });
  }
}
