import { parseComplexSelector } from "./complex-selector.ts";
import type { Compound, PseudoClass } from "./complex-selector.ts";
import { alternativesOf, UnreadableSelector } from "./parts/alternatives.ts";
import type { Alternative } from "./parts/alternatives.ts";
import { splitSelectors } from "./parts/selector-text.ts";
import { specificityOf, weightIn, weightOf } from "./parts/specificity.ts";
import type { PseudoState } from "#src/css/translate/types.js";
import { pseudoElementProblem } from "#src/css/translate/unsupported/selector-reasons.js";

const COMBINATOR_REASON = "descendant, child and sibling selectors have no WinUI meaning in a stylesheet file (a style applies to an element by its own type and classes; give the element a class, or write the rule in the component's own <style>)";
const ROOT_NAMES: ReadonlySet<string> = new Set(["root", "scope"]);
const SCOPE_CLASS = /^svelte-/u;

/**
 * A selector as one rule of the window's asks it: an element type (kebab case,
 * `text-block`), classes and states, each wanted or not. WinUI's Styles apply
 * to one element by its own type and classes, so what a selector says about an
 * element's surroundings is resolved against the markup before this.
 * Svelte's scoping class (`.svelte-abc123`) is an ordinary class here: the
 * element carries it, which is what keeps one component's `.card` from
 * styling another's.
 */
export interface ParsedSelector {
  elementType: string | null;
  classes: string[];
  /** The classes `:not(.a, .b)` excludes. */
  notClasses: string[];
  /** The first state asked for. */
  state: PseudoState | null;
  /** The other states that must hold too (`:hover:focus`). */
  moreStates: PseudoState[];
  /** The states that must not hold (`:not(:hover)`). */
  notStates: PseudoState[];
  specificity: number;
  /** `:root`, which declares custom properties and styles no element. */
  isRoot: boolean;
  /** The part of the element that is styled (`::placeholder`), or null for the element. */
  pseudoElement: string | null;
}

function fail(reason: string) {
  return {
    isValid: false,
    reason
  } as const;
}

// The scope class counts on top of a given weight, as it does on every other rule of the component.
function weightOfCompound(compound: Compound) {
  const isGiven = compound.pseudoClasses.some(pseudoClass => weightIn(pseudoClass) !== null);
  const scopes = compound.classes.filter(name => SCOPE_CLASS.test(name)).length;
  const weight = specificityOf([compound]);
  return weightOf(
           isGiven ? {
    ...weight,
    classes: weight.classes + scopes
  } : weight
         );
}

function isRootName({ name }: PseudoClass) {
  return ROOT_NAMES.has(name);
}

function selectorOf({ alternative, compound, warnings }: {
  alternative: Alternative;
  compound: Compound;
  warnings: readonly string[];
}) {
  const [state = null, ...moreStates] = alternative.states;
  return {
    isValid: true,
    warnings,
    selector: {
      elementType: alternative.elementType,
      classes: [...alternative.classes],
      notClasses: [...alternative.notClasses],
      state,
      moreStates,
      notStates: [...alternative.notStates],
      specificity: weightOfCompound(compound),
      isRoot: compound.pseudoClasses.some(isRootName),
      pseudoElement: compound.pseudoElement?.name ?? null
    } satisfies ParsedSelector
  } as const;
}

function compoundProblem(compound: Compound) {
  const { pseudoElement, pseudoClasses, classes, elementType } = compound;
  const elementProblem = pseudoElement === null ? null : pseudoElementProblem(pseudoElement);
  const isRefused = elementProblem !== null;
  if (isRefused) {
    return elementProblem;
  }

  const isRoot = pseudoClasses.some(isRootName);
  const hasMore = classes.length > 0 || elementType !== null || pseudoClasses.length > 1;
  const isRootWithMore = isRoot && hasMore;
  return isRootWithMore ? ":root cannot be combined with a class, type or state" : null;
}

function parsedSelectors(text: string) {
  const parsed = parseComplexSelector(text);
  if (!parsed.isValid) {
    return [fail(parsed.reason)];
  }

  const [compound] = parsed.compounds;
  const isSingle = parsed.compounds.length === 1 && compound !== undefined && compound.combinator === null;
  if (!isSingle) {
    return [fail(COMBINATOR_REASON)];
  }

  const problem = compoundProblem(compound);
  const isRefused = problem !== null;
  if (isRefused) {
    return [fail(problem)];
  }

  try {
    const warnings: string[] = [];
    const alternatives = alternativesOf({
      compound,
      leaveOut: warning => warnings.push(warning)
    });
    return alternatives.map((alternative, i) => selectorOf({
      alternative,
      compound,
      warnings: i === 0 ? warnings : []
    }));
  } catch (error) {
    if (!(error instanceof UnreadableSelector)) {
      throw error;
    }

    return [fail(error.message)];
  }
}

/** A selector of a list: parsed, or why it has no WinUI meaning. */
type SelectorResult = ReturnType<typeof fail> | {
  readonly isValid: true;
  /** What a list that forgives left out of it, as CSS has it. */
  readonly warnings: readonly string[];
  readonly selector: ParsedSelector;
};

/**
 * Parses a comma-separated selector list, each of which becomes a rule, or
 * several where it says "either" (`:is(.a, .b)`). Each result is the parsed
 * selector, or the reason it has no WinUI meaning.
 */
export function parseSelectorList(text: string) {
  return splitSelectors(text).filter(selector => selector !== "").flatMap(selector => {
    const results: readonly SelectorResult[] = parsedSelectors(selector);
    return results;
  });
}
