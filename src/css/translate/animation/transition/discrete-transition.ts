import { DEFAULT_EASING, fromToTrack, runTrack, swapLastValue, targetOf, timingTail, writeOf } from "./storyboard-transition.ts";
import type { GroupInput, WriteContext } from "#src/css/translate/engine/property-kit.js";
import { COLLAPSED, DISCRETE_MEMBERS, discretePropertyOf, discreteValueOf, VISIBILITY_PROPERTY, VISIBLE } from "#src/css/translate/animation/discrete-properties.js";
import { TrackKind } from "#src/css/translate/animation/tracks/track-values.js";

export const ALLOW_DISCRETE = "allow-discrete";

const MIDPOINT = 0.5;

interface DiscreteTransition {
  to: string;
  durationMs: number;
  delayMs: number;
}

const discreteResolved = new Map<string, DiscreteTransition>();

/** The target of a property that flips rather than animates. */
export function discreteTargetOf(property: string) {
  return targetOf(property.toLowerCase());
}

// The value a rule gave the WinUI property of a discrete member: the last of the members that set it.
function writtenWinuiValue({ input, property }: {
  input: GroupInput;
  property: string;
}) {
  const written = DISCRETE_MEMBERS.filter(member => discretePropertyOf(member) === property).map(member => ({
    member,
    word: input.computed.get(member)?.value
  })).findLast(entry => entry.word !== undefined);
  const fallback = property === VISIBILITY_PROPERTY ? VISIBLE : undefined;
  return written === undefined ? fallback : discreteValueOf({
    member: written.member,
    word: written.word ?? ""
  }) ?? fallback;
}

// `display 200ms allow-discrete`: a hide waits for the duration (and delay), a show is at once; any other keyword
// property takes its new value at the middle of the duration.
/** The write that flips a property part way through. */
export function discreteWrite({ input, member, durationMs, rest }: {
  input: GroupInput;
  member: string;
  durationMs: number;
  rest: readonly string[];
}) {
  const property = discretePropertyOf(member) ?? "";
  const to = writtenWinuiValue({
    input,
    property
  });
  const isValueMissing = to === undefined;
  if (isValueMissing) {
    return [];
  }

  const { delayMs } = timingTail({
    reader: input.reading("transition"),
    rest,
    accepted: [ALLOW_DISCRETE],
    takes: `a ${member} transition takes a duration, allow-discrete and a delay`
  });
  return writeOf({
    registry: discreteResolved,
    target: discreteTargetOf(property),
    transition: {
      to,
      durationMs,
      delayMs
    }
  });
}

// The old value for the first half of the duration, the new one after it, held to the end.
function flipTrack({ property, from, to }: {
  property: string;
  from: string;
  to: string;
}) {
  const track = fromToTrack({
    target: property,
    kind: TrackKind.DISCRETE,
    brush: null,
    from,
    to
  });
  track.frames.splice(1, 0, {
    offset: MIDPOINT,
    value: to,
    easing: null
  });
  return track;
}

// When an element goes from visible to collapsed, a Storyboard keeps it visible for the duration, then collapses it;
// any other keyword property flips to its new value at the middle of the duration.
/** Lowers a discrete transition. */
export function animateDiscrete({ context, property }: {
  context: WriteContext;
  property: string;
}) {
  const transition = discreteResolved.get(context.value);
  const isUnknown = transition === undefined;
  if (isUnknown) {
    return null;
  }

  const { to, durationMs, delayMs } = transition;
  const name = discreteTargetOf(property);
  const from = swapLastValue({
    control: context.control,
    key: name,
    value: to
  });
  const isUnchanged = from === undefined || from === to;
  if (isUnchanged) {
    return null;
  }

  const isVisibility = property === VISIBILITY_PROPERTY;
  const isHide = from === VISIBLE && to === COLLAPSED;
  const isShow = isVisibility && !isHide;
  if (isShow) {
    return null;
  }

  const track = isVisibility ? fromToTrack({
    target: property,
    kind: TrackKind.DISCRETE,
    brush: null,
    from: VISIBLE,
    to: COLLAPSED
  }) : flipTrack({
    property,
    from: String(from),
    to
  });
  return runTrack({
    context,
    name,
    timing: {
      durationMs,
      delayMs,
      easing: DEFAULT_EASING
    },
    track,
    brushes: []
  });
}
