import { type Declaration, SEVERITY_ERROR } from "#src/css/translate/types.js";
import { parseNumber, splitCommas } from "#src/css/parse/math/values.js";
import type { GroupInput } from "#src/css/translate/engine/property-kit.js";
import { COMPOSITION, DELAY, DIRECTION, DIRECTIONS, DURATION, FILL, FILLS, INFINITE, INITIAL, ITERATIONS, NAME, NONE, PAUSED, PLAY_STATE, PLAY_STATES, TIMING } from "./animation-members.ts";
import { AnimationComposition, composedTracks } from "./composed-tracks.ts";
import { inSpace, tracksOf } from "#src/css/translate/animation/animation-tracks.js";
import { parseEasing } from "#src/css/translate/animation/easing.js";
import { signedMilliseconds } from "#src/css/translate/animation/tracks/signed-time.js";
import type { AnimationSpec } from "#src/css/translate/animation/animation-xaml.js";

// The comma list a longhand holds, which a shorter list repeats to the length of the names.
/** The comma-separated items of a longhand. */
export function listOf(declaration: Declaration | undefined) {
  return declaration === undefined ? [] : splitCommas(declaration.value).map(item => item.trim());
}

function itemOf({ list, i, initial }: {
  list: readonly string[];
  i: number;
  initial: string;
}) {
  return list.length === 0 ? initial : list[i % list.length] ?? initial;
}

// The reader of a longhand the element wrote; one it did not write has its initial value, which cannot fail.
/** Reads the item of a longhand for one animation. */
export function readerOf({ input, member }: {
  input: GroupInput;
  member: string;
}) {
  return input.readers.get(member) ?? input.reading(NAME);
}

/** What reading one item of a longhand needs. */
export interface ReadInput {
  input: GroupInput;
  i: number;
  member: string;
}

/** The text of an item. */
export function itemText({ input, i, member }: ReadInput) {
  return itemOf({
    list: listOf(input.computed.get(member)),
    i,
    initial: INITIAL.get(member) ?? ""
  });
}

// One item of a keyword longhand, or null after reporting the others it could be.
/** Reads an item that is one of a set of keywords. */
export function keywordItem<Value extends string>({ input, i, member, choices }: ReadInput & {
  choices: ReadonlyMap<string, Value>;
}) {
  return readerOf({
    input,
    member
  }).keyword({
    token: itemText({
      input,
      i,
      member
    }),
    choices
  });
}

function timeItem({ input, i, member }: ReadInput) {
  const text = itemText({
    input,
    i,
    member
  });
  const milliseconds = signedMilliseconds(text);
  return milliseconds ?? readerOf({
    input,
    member
  }).expectedToken({
    what: "a time in s or ms",
    token: text
  });
}

// `infinite` as null, a whole count of at least one as itself.
/** Reads an iteration count. */
export function iterationItem({ input, i }: Omit<ReadInput, "member">) {
  const reader = readerOf({
    input,
    member: ITERATIONS
  });
  const text = itemText({
    input,
    i,
    member: ITERATIONS
  });
  const isInfinite = text.toLowerCase() === INFINITE;
  if (isInfinite) {
    return null;
  }

  const count = parseNumber(text);
  const isWhole = count !== null && Number.isInteger(count) && count >= 0;
  return isWhole ? count : reader.expectedToken({
    what: "infinite or a whole number (a fraction of an iteration has no WinUI meaning)",
    token: text
  });
}

// The tracks of the keyframes an animation names: null after an error, or where
// the keyframes belong to a sheet this one cannot see (the build checks the name
// only when it is complete, which the app's runtime is).
/** The tracks of the keyframes with a name. */
export function tracksNamed({ input, name }: {
  input: GroupInput;
  name: string;
}) {
  const isNone = name.toLowerCase() === NONE;
  const keyframes = isNone ? undefined : input.options.keyframes?.find(name);
  const isUnknown = !isNone && keyframes === undefined && input.options.keyframes?.isComplete === true;
  if (isUnknown) {
    return input.reading(NAME).error(`${NAME}: @keyframes ${name} is not declared in any stylesheet`);
  }

  return keyframes === undefined ? [] : tracksOf({
    keyframes,
    report: ({ message, at }) => input.options.report({
      severity: SEVERITY_ERROR,
      message,
      position: at
    })
  });
}

// The `animation-timing-function` of an item as CSS text, or null after an error.
/** Reads a timing function. */
export function easingItem({ input, i }: Omit<ReadInput, "member">) {
  const text = itemText({
    input,
    i,
    member: TIMING
  });
  const isEasing = parseEasing(text) !== null;
  return isEasing ? text : readerOf({
    input,
    member: TIMING
  }).expectedToken({
    what: "a timing function (ease, linear, cubic-bezier(), steps()...)",
    token: text
  });
}

const COMPOSITIONS: ReadonlyMap<string, AnimationComposition> = new Map(Object.values(AnimationComposition).map(value => [value, value]));

// One animation of the list, or null where it has a fault or plays nothing.
/** The specification of one animation of the list. */
export function specOf({ input, i, name }: {
  input: GroupInput;
  i: number;
  name: string;
}) {
  const item = {
    input,
    i
  };
  const tracks = tracksNamed({
    input,
    name
  });
  const easing = easingItem(item);
  const durationMs = timeItem({
    ...item,
    member: DURATION
  });
  const delayMs = timeItem({
    ...item,
    member: DELAY
  });
  const direction = keywordItem({
    ...item,
    member: DIRECTION,
    choices: DIRECTIONS
  });
  const fill = keywordItem({
    ...item,
    member: FILL,
    choices: FILLS
  });
  const state = keywordItem({
    ...item,
    member: PLAY_STATE,
    choices: PLAY_STATES
  });
  const iterations = iterationItem(item);
  const hasPart = tracks?.some(track => track.frames.some(frame => frame.range !== undefined)) === true;
  if (hasPart) {
    return input.reading(NAME).error(`@keyframes ${name}: a key frame in a named part (entry 25%) belongs to a view timeline; give the animation animation-timeline: view()`);
  }

  const composition = keywordItem({
    ...item,
    member: COMPOSITION,
    choices: COMPOSITIONS
  });
  const composed = tracks === null || composition === null ? null : composedTracks({
    input,
    tracks,
    composition,
    reader: readerOf({
      input,
      member: COMPOSITION
    })
  });
  const isResolved = composed !== null && easing !== null && durationMs !== null && delayMs !== null;
  const hasKeywords = direction !== null && fill !== null && state !== null;
  const isPlayed = isResolved && hasKeywords && iterations !== 0 && composed.length > 0;
  return isPlayed ? {
    name,
    durationMs,
    delayMs,
    easing,
    iterations,
    direction,
    fill,
    isPaused: state === PAUSED,
    tracks: inSpace(composed)
  } satisfies AnimationSpec : null;
}
