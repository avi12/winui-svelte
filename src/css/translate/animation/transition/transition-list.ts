import { parseEasing } from "#src/css/translate/animation/easing.js";
import type { ExpansionInput, GroupInput } from "#src/css/translate/engine/property-kit.js";
import { longhand } from "#src/css/translate/shorthand/shorthands.js";
import { signedMilliseconds } from "#src/css/translate/animation/tracks/signed-time.js";
import { parseMilliseconds, splitCommas, splitWords } from "#src/css/parse/math/values.js";

// `transition` and its five longhands: the shorthand sets each to a comma list,
// so a rule may override one of them alone, and the lists are matched up by
// CSS's rule (the property list sets the length, a shorter list repeats).

/** The longhands of `transition`. */
export const TransitionMember = {
  PROPERTY: "transition-property",
  DURATION: "transition-duration",
  TIMING: "transition-timing-function",
  DELAY: "transition-delay",
  BEHAVIOR: "transition-behavior"
} as const;

/** One of the longhands in `TransitionMember`. */
export type TransitionMember = (typeof TransitionMember)[keyof typeof TransitionMember];

/** The shorthand. */
export const TRANSITION = "transition";

/** Every longhand, in the order the shorthand sets them. */
export const TRANSITION_MEMBERS: readonly TransitionMember[] = Object.values(TransitionMember);

/** The property that stands for every one. */
export const ALL = "all";

const NONE = "none";
const NORMAL = "normal";
const ALLOW_DISCRETE = "allow-discrete";
const LIST_SEPARATOR = ", ";
const PROPERTY_NAME = /^-{0,2}[a-z][\w-]*$/iu;
const BEHAVIORS = [NORMAL, ALLOW_DISCRETE];

// A timing function nobody wrote: WinUI's implicit transitions then keep their own curve, and a Storyboard eases.
const UNWRITTEN_TIMING = "auto";

const INITIAL: ReadonlyMap<TransitionMember, string> = new Map([
  [TransitionMember.PROPERTY, ALL],
  [TransitionMember.DURATION, "0s"],
  [TransitionMember.TIMING, UNWRITTEN_TIMING],
  [TransitionMember.DELAY, "0s"],
  [TransitionMember.BEHAVIOR, NORMAL]
]);

/** One transition of the list, with its times in milliseconds. */
export interface TransitionEntry {
  /** The property's name in lower case, or `all`. */
  readonly name: string;
  readonly durationMs: number;
  readonly delayMs: number;
  /** The timing function as CSS text, or null where none is written. */
  readonly easing: string | null;
  /** Whether a property that steps may take part (`allow-discrete`). */
  readonly isDiscreteAllowed: boolean;
}

// The longhand a word of the shorthand belongs to: the first time is the duration, the second the delay.
function memberOf({ word, seen }: {
  word: string;
  seen: ReadonlyMap<TransitionMember, string>;
}) {
  const isTime = signedMilliseconds(word) !== null;
  if (isTime) {
    return seen.has(TransitionMember.DURATION) ? TransitionMember.DELAY : TransitionMember.DURATION;
  }

  const isTiming = parseEasing(word) !== null;
  if (isTiming) {
    return TransitionMember.TIMING;
  }

  const isBehavior = BEHAVIORS.includes(word.toLowerCase());
  if (isBehavior) {
    return TransitionMember.BEHAVIOR;
  }

  return PROPERTY_NAME.test(word) ? TransitionMember.PROPERTY : null;
}

function readItem({ item, reader }: Pick<ExpansionInput, "reader"> & {
  item: string;
}) {
  const seen = new Map<TransitionMember, string>();
  for (const word of splitWords(item)) {
    const member = memberOf({
      word,
      seen
    });
    const isUnreadable = member === null || seen.has(member);
    if (isUnreadable) {
      return reader.expectedToken({
        what: "a property, a duration, a timing function, a delay and allow-discrete, each once",
        token: word
      });
    }

    seen.set(member, word);
  }

  return seen;
}

/** `transition`: each item sets the five longhands, those it omits to their initial value. */
export function expandTransition({ declaration, reader }: ExpansionInput) {
  const items = splitCommas(declaration.value).map(item => readItem({
    item,
    reader
  }));
  const readable = items.filter(item => item !== null);
  const isUnreadable = readable.length < items.length;
  if (isUnreadable) {
    return [];
  }

  return TRANSITION_MEMBERS.map(member => longhand({
    declaration,
    property: member,
    value: readable.map(item => item.get(member) ?? INITIAL.get(member) ?? "").join(LIST_SEPARATOR)
  }));
}

function listOf({ input, member }: {
  input: GroupInput;
  member: TransitionMember;
}) {
  const written = input.computed.get(member)?.value ?? INITIAL.get(member) ?? "";
  return splitCommas(written).map(item => item.trim());
}

// A list's items, each read by `parse`; one it cannot read is reported and stands as its initial value.
function readList<Value>({ input, member, what, initial, parse }: {
  input: GroupInput;
  member: TransitionMember;
  what: string;
  initial: Value;
  parse(token: string): Value | null;
}) {
  return listOf({
    input,
    member
  }).map(token => {
    const value = parse(token);
    const isUnreadable = value === null;
    if (isUnreadable) {
      input.readers.get(member)?.expectedToken({
        what,
        token
      });
      return initial;
    }

    return value;
  });
}

function parseTiming(token: string) {
  const isReadable = token === UNWRITTEN_TIMING || parseEasing(token) !== null;
  return isReadable ? token : null;
}

function parseBehavior(token: string) {
  const lower = token.toLowerCase();
  return BEHAVIORS.includes(lower) ? lower : null;
}

function repeated<Value>({ list, i }: {
  list: readonly Value[];
  i: number;
}) {
  return list[i % list.length];
}

/** The transitions an element's rules ask for, `none` leaving none; what a longhand gets wrong is reported. */
export function transitionEntries(input: GroupInput) {
  const names = listOf({
    input,
    member: TransitionMember.PROPERTY
  });
  const isNone = names.length === 1 && names[0]?.toLowerCase() === NONE;
  const badName = names.find(name => !PROPERTY_NAME.test(name));
  const hasBadName = badName !== undefined;
  if (hasBadName) {
    input.readers.get(TransitionMember.PROPERTY)?.expectedToken({
      what: "none, all or the names of properties",
      token: badName
    });
  }

  const durations = readList({
    input,
    member: TransitionMember.DURATION,
    what: "a time in s or ms",
    initial: 0,
    parse: parseMilliseconds
  });
  const delays = readList({
    input,
    member: TransitionMember.DELAY,
    what: "a time in s or ms",
    initial: 0,
    parse: signedMilliseconds
  });
  const timings = readList({
    input,
    member: TransitionMember.TIMING,
    what: "a timing function (ease, linear, cubic-bezier(), steps()...)",
    initial: UNWRITTEN_TIMING,
    parse: parseTiming
  });
  const behaviors = readList({
    input,
    member: TransitionMember.BEHAVIOR,
    what: "normal or allow-discrete",
    initial: NORMAL,
    parse: parseBehavior
  });
  return isNone || hasBadName ? [] : names.map((name, i) => {
    const timing = repeated({
      list: timings,
      i
    }) ?? UNWRITTEN_TIMING;
    return {
      name: name.toLowerCase(),
      durationMs: repeated({
        list: durations,
        i
      }) ?? 0,
      delayMs: repeated({
        list: delays,
        i
      }) ?? 0,
      easing: timing === UNWRITTEN_TIMING ? null : timing,
      isDiscreteAllowed: repeated({
        list: behaviors,
        i
      }) === ALLOW_DISCRETE
    } satisfies TransitionEntry;
  });
}

/** Whether the rules transition a property, by its own name or by `all`. */
export function isTransitioned({ input, member }: {
  input: GroupInput;
  member: string;
}) {
  const hasList = TRANSITION_MEMBERS.some(longhandName => input.computed.has(longhandName));
  const names = hasList ? listOf({
    input,
    member: TransitionMember.PROPERTY
  }).map(name => name.toLowerCase()) : [];
  return names.includes(member) || names.includes(ALL);
}
