import { parseComplexSelector } from "./complex-selector.ts";
import { splitSelectors } from "./parts/selector-text.ts";
import { isSameSpecificity, specificityOf, specificityOfList, strongest, weightPseudoClass } from "./parts/specificity.ts";

const NESTING_SELECTOR = "&";
const PSEUDO_ELEMENT = "::";

function isCompound(selector: string) {
  const parsed = parseComplexSelector(selector);
  return !parsed.isValid || parsed.compounds.length === 1;
}

// The specificity a selector has when `&` counts as the strongest of the parents, as CSS counts it.
function withNestedWeight({ selector, outer, parents, count }: {
  selector: string;
  outer: string;
  parents: readonly string[];
  /** How often the nested selector names the parent. */
  count: number;
}) {
  const own = specificityOfList(outer);
  const best = strongest(parents.map(parent => specificityOfList(parent)));
  const parsed = parseComplexSelector(selector);
  const isPlain = !parsed.isValid || isSameSpecificity({
    first: own,
    second: best
  });
  if (isPlain) {
    return selector;
  }

  const written = specificityOf(parsed.compounds);
  const weight = weightPseudoClass({
    ids: written.ids + (best.ids - own.ids) * count,
    classes: written.classes + (best.classes - own.classes) * count,
    types: written.types + (best.types - own.types) * count
  });
  const elementStart = selector.lastIndexOf(PSEUDO_ELEMENT);
  const hasElement = elementStart > 0;
  return hasElement ? `${selector.slice(0, elementStart)}${weight}${selector.slice(elementStart)}` : `${selector}${weight}`;
}

function nested({ part, parents }: {
  part: string;
  parents: readonly string[];
}) {
  const pieces = part.split(NESTING_SELECTOR);
  const count = Math.max(1, pieces.length - 1);
  const isRelative = pieces.length === 1;
  // `.dark &` under `.a .b` is a `.b` in an `.a`, wherever the `.dark` is
  const isInside = !isRelative && pieces[0] !== "" && !parents.every(isCompound);
  const isRepeated = count > 1 && parents.length > 1;
  const isList = isInside || isRepeated;
  if (isList) {
    return [part.replaceAll(NESTING_SELECTOR, `:is(${parents.join(", ")})`)];
  }

  return parents.map(outer => withNestedWeight({
    selector: isRelative ? `${outer} ${part}` : part.replaceAll(NESTING_SELECTOR, outer),
    outer,
    parents,
    count
  }));
}

/**
 * The selector list a nested rule stands for, written out as CSS Nesting has
 * it: `&` is any of the parent's selectors and counts as the strongest of them,
 * and a nested selector without one is relative to the parent (`> .item`).
 */
export function flattenNestedSelector({ parent, child }: {
  parent: string;
  child: string;
}) {
  const parents = splitSelectors(parent);
  return splitSelectors(child).flatMap(part => nested({
    part,
    parents
  })).join(", ");
}
