import type { Level, TemplateElement } from "#src/css/relational/selectors/template-elements.js";
import { UnresolvableSelector } from "#src/css/relational/selectors/unresolvable.js";
import { allOf, matchOf, maybe } from "./formula.ts";
import type { PseudoClass } from "#src/css/parse/selectors/complex-selector.js";
import { type Nth, placeInItems } from "./repeated.ts";

const RADIX = 10;
const NTH_PATTERN = /^\s*(?<step>[+-]?\d*)n\s*(?:(?<sign>[+-])\s*(?<offset>\d+))?\s*$/iu;
const PLAIN_NUMBER = /^\s*[+-]?\d+\s*$/u;
const LIST = /^(?<formula>.*?)\s+of\s+(?<list>.+)$/isu;
const TYPED = "of-type";
const FROM_END = "last";
const ONLY = "only";
const NTH = "nth";
const FIRST_PLACE = {
  step: 0,
  offset: 1
};
const KEYWORDS = new Map([
  ["odd", {
    step: 2,
    offset: 1
  }],
  ["even", {
    step: 2,
    offset: 0
  }]
]);

/** The pseudo-classes about an element's place among its siblings. */
export const POSITIONS: ReadonlySet<string> = new Set([
  "first-child",
  "last-child",
  "only-child",
  "nth-child",
  "nth-last-child",
  "first-of-type",
  "last-of-type",
  "only-of-type",
  "nth-of-type",
  "nth-last-of-type"
]);

function stepOf(raw: string) {
  const isImplicit = raw === "" || raw === "+";
  if (isImplicit) {
    return 1;
  }

  return raw === "-" ? -1 : Number.parseInt(raw, RADIX);
}

// `an+b`, `odd`, `even` or a number: the step and offset, or null for anything else.
function parseNth(argument: string) {
  const keyword = KEYWORDS.get(argument.trim().toLowerCase());
  const isKeyword = keyword !== undefined;
  if (isKeyword) {
    return keyword;
  }

  if (PLAIN_NUMBER.test(argument)) {
    return {
      step: 0,
      offset: Number.parseInt(argument, RADIX)
    } satisfies Nth;
  }

  const { step, sign, offset = "0" } = NTH_PATTERN.exec(argument)?.groups ?? {};
  const isUnreadable = step === undefined;
  return isUnreadable ? null : {
    step: stepOf(step),
    offset: (sign === "-" ? -1 : 1) * Number.parseInt(offset, RADIX)
  } satisfies Nth;
}

/** Whether a position satisfies an nth formula. */
function isNthPosition({ position, step, offset }: Nth & {
  position: number;
}) {
  const distance = position - offset;
  const isFixed = step === 0;
  if (isFixed) {
    return distance === 0;
  }

  const index = distance / step;
  return index >= 0 && Number.isInteger(index);
}

/** What a positional pseudo-class asks: the places it takes, from which ends, and among which siblings. */
interface PositionTest {
  readonly nth: Nth;
  readonly isFromStart: boolean;
  readonly isFromEnd: boolean;
  /** Whether only siblings of the element's own type count. */
  readonly isTyped: boolean;
  /** The selector list a sibling must match to count (`:nth-child(2 of .item)`), or null for every one. */
  readonly list: string | null;
}

/** Reads a positional pseudo-class; throws UnresolvableSelector for a formula CSS does not have. */
export function positionTestOf({ name, argument }: PseudoClass) {
  const isTyped = name.endsWith(TYPED);
  const isOnly = name.startsWith(ONLY);
  const isLast = name.includes(FROM_END);
  const isFormula = name.startsWith(NTH);
  const { formula = argument ?? "", list = null } = isTyped ? {} : LIST.exec(argument ?? "")?.groups ?? {};
  const nth = isFormula ? parseNth(formula) : FIRST_PLACE;
  const isUnreadable = nth === null;
  if (isUnreadable) {
    throw new UnresolvableSelector(`:${name}(${argument ?? ""}) is not an+b, odd or even`);
  }

  return {
    nth,
    isFromStart: !isLast || isOnly,
    isFromEnd: isLast || isOnly,
    isTyped,
    list
  } satisfies PositionTest;
}

/** How many siblings are on one side of an element: exactly, or at least. */
interface Count {
  readonly count: number;
  readonly isExact: boolean;
}

type Items = readonly (TemplateElement | null)[];

interface Counting {
  readonly element: TemplateElement;
  readonly nth: Nth;
  /** Whether a sibling counts. */
  isCounted(sibling: TemplateElement): boolean;
}

function countOf({ items, isCounted }: Pick<Counting, "isCounted"> & {
  items: Items;
}) {
  const elements = items.filter(item => item !== null).filter(({ tag }) => tag !== null);
  return {
    count: elements.filter(isCounted).length,
    isExact: elements.length === items.length
  } satisfies Count;
}

// The siblings on one side of a place: the ones beside it, and beside the block it is in.
function sideCount({ level, place, isFromEnd, isCounted }: Pick<Counting, "isCounted"> & {
  level: Level;
  place: number;
  isFromEnd: boolean;
}) {
  const { items, isWhole, isRepeated, outer } = level;
  const own = countOf({
    items: isFromEnd ? items.slice(place + 1) : items.slice(0, place),
    isCounted
  });
  if (isWhole || outer === null) {
    return {
      ...own,
      isExact: own.isExact && isWhole
    } satisfies Count;
  }

  const around: Count = sideCount({
    ...outer,
    isFromEnd,
    isCounted
  });
  const isOnce = isRepeated === outer.level.isRepeated;
  return {
    count: own.count + around.count,
    isExact: own.isExact && around.isExact && isOnce
  } satisfies Count;
}

function besideMatch({ element, nth, side }: Pick<Counting, "element" | "nth"> & {
  side: Count;
}) {
  if (side.isExact) {
    const isPlace = isNthPosition({
      ...nth,
      position: side.count + 1
    });
    return matchOf(isPlace);
  }

  // Further along than the last place the formula takes, however many more there are
  const isPast = nth.step <= 0 && side.count + 1 > nth.offset;
  return isPast ? matchOf(false) : maybe(`<${element.name}> has siblings that depend on an {#if}, an {#each}, a component or a snippet, or is the root of the component, so its position is not fixed: give it a class`);
}

// The place of an element in the items of an {#each}, counted from the start or, with the list's length, from the end.
function itemMatch({ element, nth, isCounted, isFromEnd }: Counting & {
  isFromEnd: boolean;
}) {
  const { level } = element;
  const { items, each, outer } = level;
  const index = items.indexOf(element);
  const isBesideItems = each !== null && outer !== null;
  if (!isBesideItems) {
    return null;
  }

  const within = countOf({
    items: isFromEnd ? items.slice(index + 1) : items.slice(0, index),
    isCounted
  });
  const whole = countOf({
    items,
    isCounted
  });
  const around = sideCount({
    ...outer,
    isFromEnd,
    isCounted
  });
  const isExact = whole.isExact && around.isExact;
  if (!isExact) {
    return besideMatch({
      element,
      nth,
      side: {
        count: within.count + around.count,
        isExact: false
      }
    });
  }

  const hasLength = !isFromEnd || each.length !== null;
  return hasLength ? placeInItems({
    element,
    nth,
    first: around.count + within.count + 1,
    stride: whole.count,
    index: isFromEnd ? `(${each.length ?? ""} - 1 - ${each.index})` : each.index
  }) : maybe(`<${element.name}> is counted from the end of a list that is made anew for each item: put the list in a variable, or give the element a class`);
}

function sideMatch({ isFromEnd, ...counting }: Counting & {
  isFromEnd: boolean;
}) {
  const { element, isCounted } = counting;
  const { level } = element;
  return itemMatch({
    ...counting,
    isFromEnd
  }) ?? besideMatch({
    ...counting,
    side: sideCount({
      level,
      place: level.items.indexOf(element),
      isFromEnd,
      isCounted
    })
  });
}

/** Whether an element is in one of the places a positional pseudo-class takes, as far as its siblings are fixed. */
export function positionMatch({ element, test: { nth, isFromStart, isFromEnd }, isCounted }: Omit<Counting, "nth"> & {
  test: PositionTest;
}) {
  const ends = [...isFromStart ? [false] : [], ...isFromEnd ? [true] : []];
  return allOf(
           ends.map(isEnd => sideMatch({
    element,
    nth,
    isCounted,
    isFromEnd: isEnd
  }))
         );
}
