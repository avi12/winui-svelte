import { parseComplexSelector } from "#src/css/parse/selectors/complex-selector.js";
import type { Compound, PseudoClass } from "./compound.ts";
import { splitSelectors } from "./selector-text.ts";

/** How strong a selector is: its ids, then its classes (with attributes and pseudo-classes), then its types. */
interface Specificity {
  readonly ids: number;
  readonly classes: number;
  readonly types: number;
}

const NONE: Specificity = {
  ids: 0,
  classes: 0,
  types: 0
};
const PSEUDO_CLASS: Specificity = {
  ...NONE,
  classes: 1
};
const ID_WEIGHT = 10_000;
const CLASS_WEIGHT = 100;
// The pseudo-class whose name holds the specificity of the selector a generated class stands for.
const WEIGHT_NAME = "-winui-weight-";
const NTH_LIST = /\sof\s+(?<list>.+)$/iu;
// What counts as its most specific argument, and nothing itself.
const LISTS: ReadonlySet<string> = new Set(["is", "not", "has", "matches", "any", "-webkit-any", "-moz-any"]);
const NTH_NAMES: ReadonlySet<string> = new Set(["nth-child", "nth-last-child"]);

function plus(parts: readonly Specificity[]) {
  let sum = NONE;
  for (const part of parts) {
    sum = {
      ids: sum.ids + part.ids,
      classes: sum.classes + part.classes,
      types: sum.types + part.types
    };
  }

  return sum;
}

/** A specificity as one number, which sorts as CSS sorts them. */
export function weightOf({ ids, classes, types }: Specificity) {
  return ids * ID_WEIGHT + classes * CLASS_WEIGHT + types;
}

/** The stronger of the specificities; none for an empty list. */
export function strongest(list: readonly Specificity[]) {
  return list.toSorted((first, second) => weightOf(second) - weightOf(first)).at(0) ?? NONE;
}

/** The specificity of the strongest selector of a list; a selector that cannot be read counts nothing. */
export function specificityOfList(list: string) {
  return strongest(
    splitSelectors(list).map(selector => {
      const parsed = parseComplexSelector(selector);
      return parsed.isValid ? specificityOf(parsed.compounds) : NONE;
    })
  );
}

/** The specificity a weight pseudo-class holds, or null for any other. */
export function weightIn({ name }: PseudoClass) {
  const isWeight = name.startsWith(WEIGHT_NAME);
  if (!isWeight) {
    return null;
  }

  const [ids = 0, classes = 0, types = 0] = name.slice(WEIGHT_NAME.length).split("-").map(Number);
  return {
    ids,
    classes,
    types
  } satisfies Specificity;
}

/** The pseudo-class that gives a selector this specificity, whatever else it holds. */
export function weightPseudoClass({ ids, classes, types }: Specificity) {
  return `:${WEIGHT_NAME}${ids}-${classes}-${types}`;
}

function pseudoClassSpecificity({ name, argument }: PseudoClass) {
  const isWhere = name === "where";
  if (isWhere) {
    return NONE;
  }

  const isList = LISTS.has(name);
  const list = NTH_NAMES.has(name) ? NTH_LIST.exec(argument ?? "")?.groups?.["list"] ?? "" : "";
  const listed: Specificity = specificityOfList(isList ? argument ?? "" : list);
  return isList ? listed : plus([PSEUDO_CLASS, listed]);
}

function compoundSpecificity({ ids, classes, attributes, elementType, pseudoClasses, pseudoElement }: Compound) {
  const types = [elementType, pseudoElement].filter(part => part !== null);
  return plus([{
    ids: ids.length,
    classes: classes.length + attributes.length,
    types: types.length
  }, ...pseudoClasses.map(pseudoClassSpecificity)]);
}

/** The specificity of a complex selector, as Selectors Level 4 counts it. */
export function specificityOf(compounds: readonly Compound[]) {
  for (const { pseudoClasses } of compounds) {
    const weight = pseudoClasses.map(weightIn).find(each => each !== null);
    const isGiven = weight !== undefined;
    if (isGiven) {
      return weight;
    }
  }

  return plus(compounds.map(compoundSpecificity));
}

/** Whether two specificities are the same. */
export function isSameSpecificity({ first, second }: {
  first: Specificity;
  second: Specificity;
}) {
  return weightOf(first) === weightOf(second);
}
