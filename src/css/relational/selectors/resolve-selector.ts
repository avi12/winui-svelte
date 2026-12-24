import { type Compound, parseComplexSelector, splitSelectorList, STATE_PSEUDO_CLASSES } from "#src/css/parse/selectors/complex-selector.js";
import { isSameSpecificity, specificityOf, specificityOfList, weightIn, weightPseudoClass } from "#src/css/parse/selectors/parts/specificity.js";
import { selectorsFor } from "#src/css/relational/has/conditions.js";
import { SEVERITY_WARNING } from "#src/css/translate/types.js";
import { type Context, report } from "./context.ts";
import { matchingElements, UnresolvableSelector } from "./match.ts";
import { matches } from "./matching/matches.ts";
import { compoundsProblem, forgivenSelectors, selectorProblem } from "./matching/selector-problem.ts";
import type { TemplateElement } from "./template-elements.ts";

export { type Context, generatedName, positionOf, report } from "./context.ts";

const ROOTS: ReadonlySet<string> = new Set(["root", "scope"]);
const EXCLUDING = "not";
const GLOBAL = "global";

/** An `@scope (root) to (limit)`: the selectors inside are under the root and stop at the limit. */
export interface ScopeLimit {
  /** The selector text of the limit, which an element inside it is not styled through. */
  selector: string;
}

// `:not(.a, :hover)`: classes and states alone, which the window asks of the element itself.
function isPlainExclusion(argument: string) {
  const answers: readonly boolean[] = splitSelectorList(argument).map(selector => {
    const parsed = parseComplexSelector(selector);
    const [compound] = parsed.isValid ? parsed.compounds : [];
    const isSingle = parsed.isValid && parsed.compounds.length === 1 && compound !== undefined;
    return isSingle && compound.elementType === null && isPlainCompound(compound);
  });
  return answers.every(Boolean);
}

// Whether the element's own type, classes and states are all a compound asks.
function isPlainCompound({ ids, attributes, pseudoClasses }: Compound) {
  return ids.length === 0 && attributes.length === 0 && pseudoClasses.every(pseudoClass => {
    const { name, argument } = pseudoClass;
    const isOwn = STATE_PSEUDO_CLASSES.has(name) || ROOTS.has(name) || name === GLOBAL || weightIn(pseudoClass) !== null;
    const isExcluding = name === EXCLUDING && isPlainExclusion(argument ?? "");
    return isOwn || isExcluding;
  });
}

function needsMatching(compounds: readonly Compound[]) {
  return compounds.length > 1 || !compounds.every(isPlainCompound);
}

/** Whether any selector of a list says something the markup has to answer. */
export function listNeedsMatching(selectors: string) {
  return splitSelectorList(selectors).some(selector => {
    const parsed = parseComplexSelector(selector);
    return parsed.isValid && needsMatching(parsed.compounds);
  });
}

// The elements inside the limit: the ones it matches and what is under them.
function insideLimit({ context, limit }: {
  context: Context;
  limit: ScopeLimit | null;
}) {
  const parsed = limit === null ? null : parseComplexSelector(limit.selector);
  const compounds = parsed?.isValid === true ? parsed.compounds : [];
  const limited = new Set(compounds.length === 0 ? [] : matchingElements({
    compounds,
    elements: context.elements
  }));
  return (element: TemplateElement) => {
    for (let candidate: TemplateElement | null = element; candidate !== null; candidate = candidate.parent) {
      const isLimited = limited.has(candidate);
      if (isLimited) {
        return true;
      }
    }

    return false;
  };
}

// `:root .card` is a `.card` anywhere: every element of the window is under its root.
function withoutRoot(compounds: readonly Compound[]) {
  const [first, second, ...rest] = compounds;
  const isRoot = first !== undefined && isRootOnly(first);
  const isUnderRoot = isRoot && second?.combinator === " ";
  return isUnderRoot ? [{
    ...second,
    combinator: null
  }, ...rest] : compounds;
}

function isRootOnly({ elementType, classes, pseudoClasses }: Compound) {
  const isBare = elementType === null && classes.length === 0;
  return isBare && pseudoClasses.length === 1 && pseudoClasses.every(({ name }) => ROOTS.has(name));
}

// Each selector with the specificity of the one it stands for, and the part of the element it styles.
function finished({ selector, compounds }: {
  selector: string;
  compounds: readonly Compound[];
}) {
  const specificity = specificityOf(compounds);
  const part = compounds.at(-1)?.pseudoElement ?? null;
  const isSame = isSameSpecificity({
    first: specificity,
    second: specificityOfList(`${selector}${part === null ? "" : `::${part.name}`}`)
  });
  return `${selector}${isSame ? "" : weightPseudoClass(specificity)}${part === null ? "" : `::${part.name}`}`;
}

// What the lists that forgive leave out: a warning each, and an error when nothing is left.
function reportForgiven({ context, compounds, selector, at }: {
  context: Context;
  compounds: readonly Compound[];
  selector: string;
  at: number;
}) {
  for (const message of forgivenSelectors(compounds)) {
    report({
      context,
      message: `selector "${selector}": ${message}`,
      at,
      severity: SEVERITY_WARNING
    });
  }

  const lists = compounds.flatMap(({ pseudoClasses }) => pseudoClasses.filter(({ name }) => name === "is" || name === "where"));
  const emptied = lists.map(({ argument }) => splitSelectorList(argument ?? "").map(selectorProblem)).find(problems => problems.length > 0 && problems.every(problem => problem !== null));
  const [problem] = emptied ?? [];
  const isEmptied = problem !== undefined && problem !== null;
  if (isEmptied) {
    throw new UnresolvableSelector(problem);
  }
}

function resolvedSelector({ context, selector, compounds, at, limit }: {
  context: Context;
  selector: string;
  compounds: readonly Compound[];
  at: number;
  limit: ScopeLimit | null;
}) {
  const problem = compoundsProblem(compounds);
  const isRefused = problem !== null;
  if (isRefused) {
    throw new UnresolvableSelector(problem);
  }

  reportForgiven({
    context,
    compounds,
    selector,
    at
  });
  const isLimited = insideLimit({
    context,
    limit
  });
  const matched = new Map([...matches({
    compounds: withoutRoot(compounds),
    elements: context.elements
  })].filter(([element]) => !isLimited(element)));
  return selectorsFor({
    context,
    key: `${selector}|${limit?.selector ?? ""}`,
    matched
  }).map(each => finished({
    selector: each,
    compounds
  })).join(", ");
}

function resolveSelector({ context, selector, at, limit }: {
  context: Context;
  selector: string;
  at: number;
  limit: ScopeLimit | null;
}) {
  const parsed = parseComplexSelector(selector);
  const isPlain = !parsed.isValid || !needsMatching(parsed.compounds);
  if (isPlain) {
    return selector;
  }

  const key = `${selector}|${limit?.selector ?? ""}`;
  const known = context.resolved.get(key);
  const isKnown = known !== undefined;
  if (isKnown) {
    return known;
  }

  try {
    const resolved = resolvedSelector({
      context,
      selector,
      compounds: parsed.compounds,
      at,
      limit
    });
    context.resolved.set(key, resolved);
    return resolved;
  } catch (error) {
    if (!(error instanceof UnresolvableSelector)) {
      throw error;
    }

    report({
      context,
      message: `selector "${selector}": ${error.message}`,
      at
    });
    return selector;
  }
}

/** A selector list with each selector resolved to the generated class its elements get. */
export function resolveSelectorList({ context, selectors, at, limit = null }: {
  context: Context;
  selectors: string;
  at: number;
  limit?: ScopeLimit | null;
}) {
  return splitSelectorList(selectors).map(selector => resolveSelector({
    context,
    selector,
    at,
    limit
  })).join(", ");
}
