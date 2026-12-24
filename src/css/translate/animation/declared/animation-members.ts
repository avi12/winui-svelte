import { DerivedMap } from "#src/runtime/derived-map.js";
import { AnimationDirection, AnimationFill } from "#src/css/translate/animation/animation-xaml.js";
import type { AnimationSpec } from "#src/css/translate/animation/animation-xaml.js";
import { parseNumber, splitCommas, splitWords } from "#src/css/parse/math/values.js";
import type { Amount } from "#src/css/translate/animation/tracks/transform-values.js";
import { parseEasing } from "#src/css/translate/animation/easing.js";
import type { ExpansionInput } from "#src/css/translate/engine/property-kit.js";
import { longhand } from "#src/css/translate/shorthand/shorthands.js";
import { signedMilliseconds } from "#src/css/translate/animation/tracks/signed-time.js";
import { splitRange } from "#src/css/parse/conditions/scroll-timeline.js";

export const ANIMATION = "animation";

export const NAME = "animation-name";

export const DURATION = "animation-duration";

export const TIMING = "animation-timing-function";

export const DELAY = "animation-delay";

export const ITERATIONS = "animation-iteration-count";

export const DIRECTION = "animation-direction";

export const FILL = "animation-fill-mode";

export const PLAY_STATE = "animation-play-state";

export const COMPOSITION = "animation-composition";

export const TIMELINE = "animation-timeline";

export const RANGE = "animation-range";

export const RANGE_START = "animation-range-start";

export const RANGE_END = "animation-range-end";

export const NONE = "none";

export const INFINITE = "infinite";

export const PAUSED = "paused";

const LIST_SEPARATOR = ", ";

/** The longhands of `animation`, which its shorthand expands to. */
export const ANIMATION_MEMBERS = [
  NAME,
  DURATION,
  TIMING,
  DELAY,
  ITERATIONS,
  DIRECTION,
  FILL,
  PLAY_STATE
] as const;

/** The longhands that link an animation to a timeline; the shorthand sets only a timeline it names. */
export const TIMELINE_MEMBERS = [TIMELINE, RANGE_START, RANGE_END] as const;

export const DIRECTIONS: ReadonlyMap<string, AnimationDirection> = new Map(
  Object.values(AnimationDirection).map(direction => [direction, direction] as const)
);

export const FILLS: ReadonlyMap<string, AnimationFill> = new Map(
  Object.values(AnimationFill).map(fill => [fill, fill] as const)
);

export const PLAY_STATES: ReadonlyMap<string, string> = new Map([["running", "running"], [PAUSED, PAUSED]] as const);

export const INITIAL = new Map<string, string>([
  [NAME, NONE],
  [DURATION, "0s"],
  [TIMING, "ease"],
  [DELAY, "0s"],
  [ITERATIONS, "1"],
  [DIRECTION, "normal"],
  [FILL, NONE],
  [PLAY_STATE, "running"],
  [COMPOSITION, "replace"],
  [TIMELINE, "auto"],
  [RANGE_START, "normal"],
  [RANGE_END, "normal"]
]);

const DASHED_NAME = /^--[\w-]+$/u;

/** The animations of an element and what its transform is while they have it. */
export interface AnimationPlan {
  readonly specs: readonly AnimationSpec[];
  /** The components the element's own `transform` sets, by name. */
  readonly resting: readonly (readonly [string, Amount])[];
  /** `transform-origin`, as the `origin` write spells it. */
  readonly origin: string;
  /** The path an animated `offset-distance` runs along, as the motion path module wrote it; null for none. */
  readonly path: string | null;
}

// The plans the lowering resolved, by the text the write carries: the write is a
// string, and the runtime that applies it is the one that lowered it.
export const resolved = new DerivedMap<string, AnimationPlan>();

function isTime(token: string) {
  return signedMilliseconds(token) !== null;
}

function isIterationCount(token: string) {
  return token.toLowerCase() === INFINITE || parseNumber(token) !== null;
}

function isTimelineWord(lower: string) {
  const isFunction = lower.startsWith("scroll(") || lower.startsWith("view(");
  return isFunction || lower === "auto" || DASHED_NAME.test(lower);
}

// The members whose keyword or number a word may be, tried in order.
const WORD_MEMBERS: readonly (readonly [string, (lower: string) => boolean])[] = [
  [TIMING, lower => parseEasing(lower) !== null],
  [ITERATIONS, isIterationCount],
  [DIRECTION, lower => DIRECTIONS.has(lower)],
  [FILL, lower => FILLS.has(lower) && lower !== NONE],
  [PLAY_STATE, lower => PLAY_STATES.has(lower)],
  [TIMELINE, isTimelineWord]
];

// The member each word of one `animation` item belongs to; the first time is the
// duration and the second the delay; a word that is none of them is the name.
function classify({ word, hasDuration }: {
  word: string;
  hasDuration: boolean;
}) {
  const lower = word.toLowerCase();
  const timeMember = hasDuration ? DELAY : DURATION;
  return isTime(word) ? timeMember : WORD_MEMBERS.find(([, matches]) => matches(lower))?.[0] ?? NAME;
}

// One item of the shorthand's list as the value of each longhand.
function itemValues(item: string) {
  const values = new Map(INITIAL);
  let hasDuration = false;
  for (const word of splitWords(item)) {
    const member = classify({
      word,
      hasDuration
    });
    hasDuration ||= member === DURATION;
    values.set(member, word);
  }

  return values;
}

/** `animation`: each item sets the eight longhands, those it omits to their initial value, and a timeline it names. */
export function expandAnimation({ declaration }: ExpansionInput) {
  const items = splitCommas(declaration.value).map(itemValues);
  const isLinked = items.some(values => values.get(TIMELINE) !== INITIAL.get(TIMELINE));
  return [...ANIMATION_MEMBERS, ...isLinked ? [TIMELINE] : []].map(member => longhand({
    declaration,
    property: member,
    value: items.map(values => values.get(member) ?? INITIAL.get(member) ?? "").join(LIST_SEPARATOR)
  }));
}

/** `animation-range`: each comma-separated item sets the start and the end of the range. */
export function expandRange({ declaration, reader }: ExpansionInput) {
  const items = splitCommas(declaration.value).map(item => splitRange(item.trim()));
  const [reason] = items.flatMap(item => item.isValid ? [] : [item.reason]);
  const hasFailed = reason !== undefined;
  if (hasFailed) {
    reader.error(`${RANGE}: ${reason}`);
    return [];
  }

  const ranges = items.flatMap(item => item.isValid ? [item.value] : []);
  return [
    longhand({
      declaration,
      property: RANGE_START,
      value: ranges.map(range => range.start).join(LIST_SEPARATOR)
    }),
    longhand({
      declaration,
      property: RANGE_END,
      value: ranges.map(range => range.end).join(LIST_SEPARATOR)
    })
  ];
}
