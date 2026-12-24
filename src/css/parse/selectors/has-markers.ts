// The classes the build gives the elements of a selector that asks for the
// state of another element (`.list:hover .item`, `.card:has(:checked)`): written
// by the build (relational), read by the window's runtime. An element is a
// number within its component; the component's scope class tells two apart.

/** The prefix of each class of a selector that asks for another element's state. */
export const HasMarker = {
  /** What every one of them starts with. */
  ANY: "wsh-",
  /** The class the rule selects, on its element while the condition holds. */
  ON: "wsh-on-",
  /** The same, for a condition that needs the opt-in `states` module. */
  ON_CONTROL_STATE: "wsh-on-state-",
  /** An element whose state counts, or that says which others belong together. */
  ELEMENT: "wsh-el-",
  /** The condition an element's rule holds under. */
  CONDITION: "wsh-if-"
} as const;

/** What is asked of another element: a state it is in, or a class it has. */
export interface MarkedTest {
  readonly isClass: boolean;
  readonly name: string;
  readonly isNot: boolean;
}

/** One thing a condition asks: that some element of the number passes every test, within the shared element; or that none does. */
export interface MarkedAsk {
  readonly element: number;
  /** The element that holds both (itself or an ancestor of each): the nearest one to the styled element counts. */
  readonly within: number;
  readonly tests: readonly MarkedTest[];
  readonly isNone: boolean;
}

/** A rule's class with what turns it on: every ask of one of the alternatives. */
export interface MarkedCondition {
  readonly on: string;
  readonly alternatives: readonly (readonly MarkedAsk[])[];
}

/** An element other rules ask about: its number, the states to listen for, and the elements it belongs to. */
export interface MarkedElement {
  readonly number: number;
  readonly states: readonly string[];
  readonly within: readonly number[];
}

const RADIX = 10;
const NOT = "!";
const CLASS = ".";
const TEST = ":";
const WITHIN = "@";
const EVERY = ",";
const EITHER = ";";
const HOLDS = "=";

function testText({ isClass, name, isNot }: MarkedTest) {
  return `${TEST}${isNot ? NOT : ""}${isClass ? CLASS : ""}${encodeURIComponent(name)}`;
}

function readTest(text: string) {
  const isNot = text.startsWith(NOT);
  const rest = isNot ? text.slice(1) : text;
  const isClass = rest.startsWith(CLASS);
  return {
    isClass,
    name: decodeURIComponent(isClass ? rest.slice(1) : rest),
    isNot
  } satisfies MarkedTest;
}

function askText({ element, within, tests, isNone }: MarkedAsk) {
  return `${isNone ? NOT : ""}${element}${WITHIN}${within}${tests.map(testText).join("")}`;
}

function readAsk(text: string) {
  const isNone = text.startsWith(NOT);
  const [ends = "", ...tests] = (isNone ? text.slice(1) : text).split(TEST);
  const [element = "", within = ""] = ends.split(WITHIN);
  return {
    element: Number.parseInt(element, RADIX),
    within: Number.parseInt(within, RADIX),
    tests: tests.map(readTest),
    isNone
  } satisfies MarkedAsk;
}

/** A condition as the class of the element it is about. */
export function conditionClass({ on, alternatives }: MarkedCondition) {
  return `${HasMarker.CONDITION}${on}${HOLDS}${alternatives.map(asks => asks.map(askText).join(EVERY)).join(EITHER)}`;
}

/** The condition a class holds, or null for any other class. */
export function conditionOf(name: string) {
  const isCondition = name.startsWith(HasMarker.CONDITION);
  if (!isCondition) {
    return null;
  }

  const [on = "", written = ""] = name.slice(HasMarker.CONDITION.length).split(HOLDS);
  return {
    on,
    alternatives: written.split(EITHER).map(asks => asks.split(EVERY).map(readAsk))
  } satisfies MarkedCondition;
}

/** A marked element as its class. */
export function elementClass({ number, states, within }: MarkedElement) {
  return `${HasMarker.ELEMENT}${number}${within.map(each => `${WITHIN}${each}`).join("")}${states.map(state => `${TEST}${encodeURIComponent(state)}`).join("")}`;
}

/** The marked element a class says its element is, or null for any other class. */
export function elementOf(name: string) {
  const isElement = name.startsWith(HasMarker.ELEMENT);
  if (!isElement) {
    return null;
  }

  const [ends = "", ...states] = name.slice(HasMarker.ELEMENT.length).split(TEST);
  const [number = 0, ...within] = ends.split(WITHIN).map(Number);
  return {
    number,
    states: states.map(state => decodeURIComponent(state)),
    within
  } satisfies MarkedElement;
}
