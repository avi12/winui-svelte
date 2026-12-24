import { combineBoth } from "#src/css/parse/conditions/media-compose.js";
import type { MediaCondition } from "#src/css/parse/conditions/media.js";
import type { PseudoState, Rule } from "#src/css/translate/types.js";

// When a rule applies, compared with and joined to another rule: an element has
// both at once where it is of both types, has both sets of classes and is in
// both sets of states.

/** The parts of a rule that say when it applies. */
export type RuleConditions = Pick<Rule, "elementType" | "classes" | "notClasses" | "state" | "moreStates" | "notStates" | "media" | "startingStyle">;

/** The conditions of a declaration of `:root`: every element, under a media query if it has one. */
export function everyElement(media?: MediaCondition) {
  return {
    elementType: null,
    classes: [],
    state: null,
    ...media === undefined ? {} : { media }
  } satisfies RuleConditions;
}

function statesOf(conditions: RuleConditions) {
  return [...conditions.state === null ? [] : [conditions.state], ...conditions.moreStates ?? []];
}

function isIn<Item>({ part, whole }: {
  part: readonly Item[] | undefined;
  whole: readonly Item[] | undefined;
}) {
  return (part ?? []).every(item => (whole ?? []).includes(item));
}

/** Text that is the same for two rules that apply at the same times. */
export function conditionsKey({ elementType, classes, notClasses = [], state, moreStates = [], notStates = [], media, startingStyle }: RuleConditions) {
  return JSON.stringify([
    elementType,
    classes.toSorted(),
    notClasses.toSorted(),
    [state ?? "", ...moreStates].toSorted(),
    notStates.toSorted(),
    media ?? null,
    startingStyle === true
  ]);
}

/** Whether every element a rule styles, whenever it does, also has `conditions`. */
export function isImplied({ rule, conditions }: {
  rule: RuleConditions;
  conditions: RuleConditions;
}) {
  const isTypeImplied = conditions.elementType === null || conditions.elementType === rule.elementType;
  const isMediaImplied = conditions.media === undefined || JSON.stringify(conditions.media) === JSON.stringify(rule.media);
  const isStartingImplied = conditions.startingStyle === undefined || rule.startingStyle === true;
  return isTypeImplied && isMediaImplied && isStartingImplied
    && isIn({
      part: conditions.classes,
      whole: rule.classes
    })
    && isIn({
      part: conditions.notClasses,
      whole: rule.notClasses
    })
    && isIn({
      part: statesOf(conditions),
      whole: statesOf(rule)
    })
    && isIn({
      part: conditions.notStates,
      whole: rule.notStates
    });
}

function union<Item>({ first = [], second = [] }: {
  first: readonly Item[] | undefined;
  second: readonly Item[] | undefined;
}) {
  return [...new Set([...first, ...second])];
}

/** The rule where `conditions` hold too, or null where an element can never have both. */
export function joined({ rule, conditions }: {
  rule: Rule;
  conditions: RuleConditions;
}) {
  const classes = union({
    first: rule.classes,
    second: conditions.classes
  });
  const notClasses = union({
    first: rule.notClasses,
    second: conditions.notClasses
  });
  const [state = null, ...moreStates] = union<PseudoState>({
    first: statesOf(rule),
    second: statesOf(conditions)
  });
  const notStates = union({
    first: rule.notStates,
    second: conditions.notStates
  });
  const isOtherType = rule.elementType !== null && conditions.elementType !== null && rule.elementType !== conditions.elementType;
  const isClassDenied = classes.some(name => notClasses.includes(name));
  const isStateDenied = notStates.some(name => name === state || moreStates.includes(name));
  const isImpossible = isOtherType || isClassDenied || isStateDenied;
  if (isImpossible) {
    return null;
  }

  const isSameMedia = JSON.stringify(rule.media) === JSON.stringify(conditions.media);
  const media = combineBoth({
    first: rule.media ?? null,
    second: isSameMedia ? null : conditions.media ?? null
  });
  return {
    ...rule,
    elementType: rule.elementType ?? conditions.elementType,
    classes,
    ...notClasses.length === 0 ? {} : { notClasses },
    state,
    ...moreStates.length === 0 ? {} : { moreStates },
    ...notStates.length === 0 ? {} : { notStates },
    ...media === null ? {} : { media },
    ...conditions.startingStyle === undefined ? {} : { startingStyle: conditions.startingStyle }
  } satisfies Rule;
}
