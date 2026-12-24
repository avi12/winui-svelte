import { type Compound, parseComplexSelector, splitSelectorList, STATE_PSEUDO_CLASSES } from "#src/css/parse/selectors/complex-selector.js";
import { weightIn } from "#src/css/parse/selectors/parts/specificity.js";
import { statesOf } from "#src/css/parse/selectors/parts/state-names.js";
import type { PseudoClass } from "#src/css/parse/selectors/parts/compound.js";
import { leftOutText, pseudoClassProblem } from "#src/css/translate/unsupported/selector-reasons.js";
import { MARKUP_ANSWERS } from "./markup-match.ts";
import { POSITIONS } from "./position.ts";

const NTH_LIST = /\sof\s+(?<list>.+)$/isu;
// The lists CSS forgives: a selector in one that a browser does not know is as if it was not written.
const FORGIVING: ReadonlySet<string> = new Set(["is", "where"]);
const STRICT: ReadonlySet<string> = new Set(["not", "has"]);
const ROOTS: ReadonlySet<string> = new Set(["root", "scope"]);

/** Whether a pseudo-class takes a list whose unknown selectors are left out (`:is()`, `:where()`). */
export function isForgiving(name: string) {
  return FORGIVING.has(name);
}

interface Verdict {
  readonly problem: string | null;
}

function listProblem({ list, name }: {
  list: string;
  name: string;
}) {
  const selectors = splitSelectorList(list);
  const isEmpty = selectors.length === 0;
  const verdicts: readonly Verdict[] = selectors.map(selector => ({ problem: selectorProblem(selector) }));
  return isEmpty ? `:${name}() needs a selector` : verdicts.find(({ problem }) => problem !== null)?.problem ?? null;
}

function pseudoProblem(pseudoClass: PseudoClass) {
  const { name, argument } = pseudoClass;
  if (STATE_PSEUDO_CLASSES.has(name)) {
    const read = statesOf(pseudoClass);
    return read.isValid ? null : read.reason;
  }

  if (STRICT.has(name)) {
    return listProblem({
      list: argument ?? "",
      name
    });
  }

  if (POSITIONS.has(name)) {
    return listProblem({
      list: NTH_LIST.exec(argument ?? "")?.groups?.["list"] ?? "*",
      name
    });
  }

  const isAnswered = FORGIVING.has(name) || MARKUP_ANSWERS.has(name) || ROOTS.has(name) || weightIn(pseudoClass) !== null;
  return isAnswered ? null : pseudoClassProblem(pseudoClass);
}

/** Why a selector's compounds cannot be matched at all, or null when they can. */
export function compoundsProblem(compounds: readonly Compound[]) {
  const misplaced = compounds.slice(0, -1).find(({ pseudoElement }) => pseudoElement !== null)?.pseudoElement;
  const isMisplaced = misplaced !== undefined && misplaced !== null;
  if (isMisplaced) {
    return `::${misplaced.name} has no elements inside or beside it`;
  }

  return compounds.flatMap(({ pseudoClasses }) => pseudoClasses.map(pseudoProblem)).find(problem => problem !== null) ?? null;
}

/** Why a selector cannot be matched at all, or null when it can. */
export function selectorProblem(selector: string) {
  const parsed = parseComplexSelector(selector);
  return parsed.isValid ? compoundsProblem(parsed.compounds) : parsed.reason;
}

/** The selectors of the forgiving lists of these compounds that are left out, each with why. */
export function forgivenSelectors(compounds: readonly Compound[]) {
  return compounds.flatMap(({ pseudoClasses }) => pseudoClasses.flatMap(({ name, argument }) => {
    const isList = FORGIVING.has(name) || STRICT.has(name);
    return isList ? splitSelectorList(argument ?? "").flatMap(selector => {
      const parsed = parseComplexSelector(selector);
      const problem = FORGIVING.has(name) ? selectorProblem(selector) : null;
      const isLeftOut = problem !== null;
      if (isLeftOut) {
        return [leftOutText({
          selector,
          name,
          problem
        })];
      }

      const inner: readonly string[] = parsed.isValid ? forgivenSelectors(parsed.compounds) : [];
      return inner;
    }) : [];
  }));
}
