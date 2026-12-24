import { parseComplexSelector } from "#src/css/parse/selectors/complex-selector.js";
import type { Compound, PseudoClass } from "./compound.ts";
import { splitSelectors } from "./selector-text.ts";
import { STATE_NAMES, statesOf } from "./state-names.ts";
import { weightIn } from "./specificity.ts";
import type { PseudoState } from "#src/css/translate/types.js";
import { isAnsweredByMarkup, leftOutText, MARKUP_ONLY, pseudoClassProblem } from "#src/css/translate/unsupported/selector-reasons.js";

// A rule of the window asks one element for a type, classes and states, each
// wanted or not wanted. What a compound says beyond that (`:is(.a, .b)`,
// `:not(.a:hover)`) is several such rules, any of which styles the element.

/** One set of what an element must be and must not be. */
export interface Alternative {
  readonly elementType: string | null;
  readonly classes: readonly string[];
  readonly notClasses: readonly string[];
  readonly states: readonly PseudoState[];
  readonly notStates: readonly PseudoState[];
}

/** A selector no rule can hold, with why. */
export class UnreadableSelector extends Error {}

// One CSS itself, or WinUI's part of it, does not know: what a list that forgives leaves out.
class UnknownSelector extends UnreadableSelector {}

interface Reading {
  /** Told of each selector a forgiving list leaves out, with why. */
  leaveOut(warning: string): void;
}

const ANYTHING: Alternative = {
  elementType: null,
  classes: [],
  notClasses: [],
  states: [],
  notStates: []
};
const MATCHING: ReadonlySet<string> = new Set(["is", "where"]);
const EXCLUDING = "not";
const ALWAYS: ReadonlySet<string> = new Set(["root", "scope", "defined"]);
const ONE_COMPOUND = "descendant, child and sibling selectors have no WinUI meaning (a style applies to an element by its own type and classes; give the element a class)";
const MOST_ALTERNATIVES = 64;

function unique<Item>(items: readonly Item[]) {
  return [...new Set(items)];
}

// Both at once, or null when nothing can be both (two types, a class that is wanted and not wanted).
function both({ first, second }: {
  first: Alternative;
  second: Alternative;
}) {
  const isTypeClash = first.elementType !== null && second.elementType !== null && first.elementType !== second.elementType;
  const joined: Alternative = {
    elementType: first.elementType ?? second.elementType,
    classes: unique([...first.classes, ...second.classes]),
    notClasses: unique([...first.notClasses, ...second.notClasses]),
    states: unique([...first.states, ...second.states]),
    notStates: unique([...first.notStates, ...second.notStates])
  };
  const isClassClash = joined.classes.some(name => joined.notClasses.includes(name));
  const isStateClash = joined.states.some(state => joined.notStates.includes(state));
  const isImpossible = isTypeClash || isClassClash || isStateClash;
  return isImpossible ? null : joined;
}

// Every part must hold: each alternative of one with each of the next.
function every(parts: readonly (readonly Alternative[])[]) {
  let alternatives: readonly Alternative[] = [ANYTHING];
  for (const part of parts) {
    alternatives = alternatives.flatMap(first => part.flatMap(second => both({
      first,
      second
    }) ?? []));

    const isEndless = alternatives.length > MOST_ALTERNATIVES;
    if (isEndless) {
      throw new UnreadableSelector("it stands for too many rules: split its lists into selectors of their own");
    }
  }

  return alternatives;
}

function onlyCompound(selector: string) {
  const parsed = parseComplexSelector(selector);
  if (!parsed.isValid) {
    throw new UnknownSelector(parsed.reason);
  }

  const [compound] = parsed.compounds;
  const isSingle = parsed.compounds.length === 1 && compound !== undefined;
  if (!isSingle) {
    throw new UnreadableSelector(ONE_COMPOUND);
  }

  return compound;
}

function negatedAlternative({ elementType, classes, notClasses, states, notStates }: Alternative) {
  const isTyped = elementType !== null;
  if (isTyped) {
    throw new UnreadableSelector(`:not(${elementType}) ${MARKUP_ONLY}`);
  }

  return [
    ...classes.map(name => ({
      ...ANYTHING,
      notClasses: [name]
    })),
    ...notClasses.map(name => ({
      ...ANYTHING,
      classes: [name]
    })),
    ...states.map(state => ({
      ...ANYTHING,
      notStates: [state]
    })),
    ...notStates.map(state => ({
      ...ANYTHING,
      states: [state]
    }))
  ] satisfies Alternative[];
}

function stateAlternatives(pseudoClass: PseudoClass) {
  const read = statesOf(pseudoClass);
  if (!read.isValid) {
    throw new UnreadableSelector(read.reason);
  }

  return read.states.map(state => ({
    ...ANYTHING,
    states: [state]
  }) satisfies Alternative);
}

function alternativesOfSelector({ selector, leaveOut }: Reading & {
  selector: string;
}) {
  const alternatives: readonly Alternative[] = alternativesOf({
    compound: onlyCompound(selector),
    leaveOut
  });
  return alternatives;
}

// `:is()` and `:where()` leave out what CSS does not know, as long as something is left.
function forgivingAlternatives({ name, selectors, leaveOut }: Reading & {
  name: string;
  selectors: readonly string[];
}) {
  const unknown: UnknownSelector[] = [];
  const alternatives = selectors.flatMap(selector => {
    try {
      return alternativesOfSelector({
        selector,
        leaveOut
      });
    } catch (error) {
      if (!(error instanceof UnknownSelector)) {
        throw error;
      }

      unknown.push(error);
      leaveOut(
        leftOutText({
        selector,
        name,
        problem: error.message
      })
      );
      return [];
    }
  });
  const [first] = unknown;
  const isNothingLeft = first !== undefined && unknown.length === selectors.length;
  if (isNothingLeft) {
    throw first;
  }

  return alternatives;
}

function pseudoClassAlternatives({ pseudoClass, leaveOut }: Reading & {
  pseudoClass: PseudoClass;
}) {
  const { name, argument } = pseudoClass;
  const isUnconditional = ALWAYS.has(name) || weightIn(pseudoClass) !== null;
  if (isUnconditional) {
    return [ANYTHING];
  }

  if (STATE_NAMES.has(name)) {
    return stateAlternatives(pseudoClass);
  }

  const selectors = splitSelectors(argument ?? "").filter(selector => selector !== "");
  if (MATCHING.has(name)) {
    return forgivingAlternatives({
      name,
      selectors,
      leaveOut
    });
  }

  const isExcluding = name === EXCLUDING;
  if (isExcluding) {
    return every(
             selectors.flatMap(selector => alternativesOfSelector({
      selector,
      leaveOut
    })).map(negatedAlternative)
           );
  }

  const problem = pseudoClassProblem(pseudoClass);
  throw isAnsweredByMarkup(pseudoClass) ? new UnreadableSelector(problem) : new UnknownSelector(problem);
}

/**
 * The rules a compound stands for, any of which styles the element. Throws
 * UnreadableSelector for what one element's type, classes and states cannot
 * say, and tells `leaveOut` what a forgiving list drops.
 */
export function alternativesOf({ compound, leaveOut }: Reading & {
  compound: Compound;
}) {
  const { ids, attributes, elementType, classes, pseudoClasses } = compound;
  const [id] = ids;
  const [attribute] = attributes;
  const isMarkup = id !== undefined || attribute !== undefined;
  if (isMarkup) {
    throw new UnreadableSelector(`${id === undefined ? `[${attribute?.name ?? ""}]` : `#${id}`} ${MARKUP_ONLY}`);
  }

  return every([[{
    ...ANYTHING,
    elementType,
    classes: unique(classes)
  }], ...pseudoClasses.map(pseudoClass => pseudoClassAlternatives({
    pseudoClass,
    leaveOut
  }))]);
}
