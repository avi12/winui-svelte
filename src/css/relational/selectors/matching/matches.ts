import type { Compound, PseudoClass } from "#src/css/parse/selectors/complex-selector.js";
import { Combinator, parseComplexSelector, splitSelectorList, STATE_PSEUDO_CLASSES } from "#src/css/parse/selectors/complex-selector.js";
import { ControlState } from "#src/css/parse/selectors/parts/control-state.js";
import { weightIn } from "#src/css/parse/selectors/parts/specificity.js";
import { statesOf } from "#src/css/parse/selectors/parts/state-names.js";
import type { TemplateElement } from "#src/css/relational/selectors/template-elements.js";
import { UnresolvableSelector } from "#src/css/relational/selectors/unresolvable.js";
import { attributeMatch, idMatch } from "./attribute-match.ts";
import { allOf, anyOf, type Match, MatchKind, matchOf, maybe, negated, NO_MATCH, type Test, when, YES } from "./formula.ts";
import { insideMatch } from "./inside-match.ts";
import { MARKUP_ANSWERS, markupMatch } from "./markup-match.ts";
import { positionMatch, POSITIONS, positionTestOf } from "./position.ts";
import { type Earlier, relationMatch } from "./relation.ts";
import { isForgiving, selectorProblem } from "./selector-problem.ts";
import { canBeInState } from "./element-members.ts";

// Selectors matched left to right against the markup. What the markup fixes is
// yes or no; a state, a class set by an expression and an element that comes
// and goes are asked of the running window.

type Elements = readonly TemplateElement[];

interface Matching {
  readonly element: TemplateElement;
  readonly elements: Elements;
}

const ROOT = "root";

function asked({ element, test }: {
  element: TemplateElement;
  test: Test;
}) {
  return when([[{
    source: element,
    within: element,
    tests: [test],
    isNone: false
  }]]);
}

function classMatch({ element, name }: {
  element: TemplateElement;
  name: string;
}) {
  if (element.classes.includes(name)) {
    return YES;
  }

  const isUnknown = element.hasDynamicClass || element.conditionalClasses.includes(name);
  return isUnknown ? asked({
    element,
    test: {
      isClass: true,
      name,
      isNot: false
    }
  }) : NO_MATCH;
}

function stateMatch({ element, pseudoClass }: {
  element: TemplateElement;
  pseudoClass: PseudoClass;
}) {
  const read = statesOf(pseudoClass);
  if (!read.isValid) {
    throw new UnresolvableSelector(read.reason);
  }

  return anyOf(
           read.states.map(name => {
    const isPossible = canBeInState({
      tag: element.tag,
      state: name
    });
    // Whatever cannot be written into is read-only, a border too
    const isAlways = !isPossible && name === ControlState.READ_ONLY;
    return isPossible ? asked({
      element,
      test: {
        isClass: false,
        name,
        isNot: false
      }
    }) : matchOf(isAlways);
  })
         );
}

function compoundsOf(selector: string) {
  const parsed = parseComplexSelector(selector);
  if (!parsed.isValid) {
    throw new UnresolvableSelector(parsed.reason);
  }

  return parsed.compounds;
}

// Whether any selector of a list matches; what a forgiving list does not know is as if it was not written.
function listMatch({ element, elements, list, name }: Matching & {
  list: string;
  name: string;
}) {
  const known = splitSelectorList(list).filter(selector => !isForgiving(name) || selectorProblem(selector) === null);
  return anyOf(
           known.map(selector => {
    const compounds = compoundsOf(selector);
    const [compound] = compounds;
    const isSingle = compounds.length === 1 && compound !== undefined;
    return isSingle ? compoundMatch({
      element,
      elements,
      compound
    }) : matches({
      compounds,
      elements
    }).get(element) ?? NO_MATCH;
  })
         );
}

function placeMatch({ element, elements, pseudoClass }: Matching & {
  pseudoClass: PseudoClass;
}) {
  const test = positionTestOf(pseudoClass);
  const { list, isTyped } = test;
  function listed(sibling: TemplateElement) {
    const match = list === null ? YES : listMatch({
      element: sibling,
      elements,
      list,
      name: pseudoClass.name
    });
    const isUndecided = match.kind === MatchKind.WHEN || match.kind === MatchKind.MAYBE;
    if (isUndecided) {
      throw new UnresolvableSelector(`which siblings are "${list ?? ""}" depends on the running app, so :${pseudoClass.name}() cannot count them at build time`);
    }

    return match.kind === MatchKind.YES;
  }

  return allOf([matchOf(listed(element)), positionMatch({
    element,
    test,
    isCounted: sibling => (!isTyped || sibling.tag === element.tag) && listed(sibling)
  })]);
}

function unseenContent({ element, elements, combinator }: Matching & {
  combinator: Combinator;
}) {
  const isBeside = combinator === Combinator.NEXT_SIBLING || combinator === Combinator.LATER_SIBLING;
  const isChildOnly = combinator === Combinator.CHILD;
  if (isBeside) {
    return element.level.hasUnseen;
  }

  const inner = isChildOnly ? [] : elements.filter(candidate => candidate !== element && candidate.start >= element.start && candidate.end <= element.end);
  return element.tag === null || [element, ...inner].some(({ childLevel }) => childLevel.hasUnseen || childLevel.hasNestedUnseen);
}

function relativeMatch({ element, elements, selector }: Matching & {
  selector: string;
}) {
  const [first, ...rest] = compoundsOf(selector);
  if (first === undefined) {
    return NO_MATCH;
  }

  const combinator = first.combinator ?? Combinator.DESCENDANT;
  const isBeside = combinator === Combinator.NEXT_SIBLING || combinator === Combinator.LATER_SIBLING;
  const container = isBeside ? element.parent : element;
  if (container === null) {
    return maybe(`<${element.name}> is at the root of the component, so what is beside it is not known`);
  }

  const found = matches({
    compounds: [{
      ...first,
      combinator
    }, ...rest],
    elements,
    start: new Map([[element, YES]])
  });
  const inside = [...found].map(([candidate, match]) => insideMatch({
    found: candidate,
    match,
    container
  }));
  const isUnseen = unseenContent({
    element,
    elements,
    combinator
  });
  return anyOf(isUnseen ? [...inside, maybe(`<${element.name}> renders a component, a snippet or other markup this file does not write, which :has() cannot see into`)] : inside);
}

function pseudoMatch({ element, elements, pseudoClass }: Matching & {
  pseudoClass: PseudoClass;
}) {
  const { name, argument } = pseudoClass;
  if (weightIn(pseudoClass) !== null) {
    return YES;
  }

  if (STATE_PSEUDO_CLASSES.has(name)) {
    return stateMatch({
      element,
      pseudoClass
    });
  }

  if (POSITIONS.has(name)) {
    return placeMatch({
      element,
      elements,
      pseudoClass
    });
  }

  if (MARKUP_ANSWERS.has(name)) {
    return markupMatch({
      element,
      pseudoClass
    });
  }

  const isRoot = name === ROOT;
  if (isRoot) {
    return NO_MATCH;
  }

  const isHas = name === "has";
  if (isHas) {
    return anyOf(
             splitSelectorList(argument ?? "").map(selector => relativeMatch({
      element,
      elements,
      selector
    }))
           );
  }

  const listed = listMatch({
    element,
    elements,
    list: argument ?? "",
    name
  });
  return name === "not" ? negated(listed) : listed;
}

function isType({ element, elementType }: {
  element: TemplateElement;
  elementType: string | null;
}) {
  return elementType === null || elementType === (element.tag ?? element.name);
}

// The parts of a compound in turn, stopping at the first the element does not have.
function compoundMatch({ element, elements, compound }: Matching & {
  compound: Compound;
}) {
  const { elementType, classes, ids, attributes, pseudoClasses } = compound;
  const plain = allOf([
    matchOf(
      isType({
      element,
      elementType
    })
    ),
    ...classes.map(name => classMatch({
      element,
      name
    })),
    ...ids.map(id => idMatch({
      element,
      id
    })),
    ...attributes.map(test => attributeMatch({
      element,
      test
    }))
  ]);
  let match: Match = plain;
  for (const pseudoClass of pseudoClasses) {
    const isDecided = match.kind === MatchKind.NEVER;
    if (isDecided) {
      break;
    }

    const asked: Match = pseudoMatch({
      element,
      elements,
      pseudoClass
    });
    match = allOf([match, asked]);
  }

  return match;
}

/**
 * The elements a complex selector matches, each with how sure that is. With
 * `start`, the selector is a relative one and its first compound relates to
 * those elements.
 */
export function matches({ compounds, elements, start }: {
  compounds: readonly Compound[];
  elements: Elements;
  start?: Earlier;
}) {
  let earlier: Earlier = start ?? new Map();
  for (const compound of compounds) {
    const matched = new Map<TemplateElement, Match>();
    for (const element of elements) {
      const related = relationMatch({
        element,
        combinator: compound.combinator,
        earlier
      });
      const result = related.kind === MatchKind.NEVER ? NO_MATCH : allOf([related, compoundMatch({
        element,
        elements,
        compound
      })]);
      const isCandidate = result.kind !== MatchKind.NEVER;
      if (isCandidate) {
        matched.set(element, result);
      }
    }

    earlier = matched;
  }

  return earlier;
}
