import type { ReadInput } from "./animation-items.ts";
import { parseRangePoint, parseTimeline, TimelineKind } from "#src/css/parse/conditions/scroll-timeline.js";
import { easingItem, itemText, iterationItem, keywordItem, readerOf, tracksNamed } from "./animation-items.ts";
import { DIRECTION, DIRECTIONS, RANGE, RANGE_END, RANGE_START, TIMELINE, TIMING } from "./animation-members.ts";
import { AnimationDirection } from "#src/css/translate/animation/animation-xaml.js";
import { isLinear, parseEasing } from "#src/css/translate/animation/easing.js";
import type { Track } from "#src/css/translate/animation/animation-tracks.js";
import type { RangePoint, TimelineRef } from "#src/css/parse/conditions/scroll-timeline.js";
import { LINKABLE, linkedTracksOf } from "#src/css/translate/animation/linked-tracks.js";
import type { GroupInput } from "#src/css/translate/engine/property-kit.js";
import type { LinkedAnimation } from "#src/css/translate/scroll/scroll-link.js";

export const LINKED_TARGET = "scroll-animation";

// `animation-timeline` of one item, or null after an error.
/** Reads the timeline of an animation. */
export function timelineItem({ input, i }: Omit<ReadInput, "member">) {
  const parsed = parseTimeline(
    itemText({
      input,
      i,
      member: TIMELINE
    })
  );
  return parsed.isValid ? parsed.value : readerOf({
    input,
    member: TIMELINE
  }).error(`${TIMELINE}: ${parsed.reason}`);
}

// One end of `animation-range` for an item: the point (null for `normal`), or null after an error.
function rangeItem({ input, i, member }: ReadInput) {
  const parsed = parseRangePoint({
    text: itemText({
      input,
      i,
      member
    }),
    isEnd: member === RANGE_END
  });
  return parsed.isValid ? {
    point: parsed.value
  } : readerOf({
    input,
    member
  }).error(`${member}: ${parsed.reason}`);
}

// Why a timeline-linked item cannot play as it is written, or null.
function linkFault({ easing, direction, iterations }: {
  easing: string;
  direction: AnimationDirection;
  iterations: number | null;
}) {
  const parsed = parseEasing(easing);
  const isStraight = parsed !== null && isLinear(parsed);
  if (!isStraight) {
    return `${TIMING}: a scroll-linked animation maps the scroll position straight onto its key frames; write linear (found "${easing}")`;
  }

  const isOnce = iterations === 1;
  if (!isOnce) {
    return "animation-iteration-count: a scroll-linked animation runs once across its range; write 1";
  }

  const isPlayedBack = direction === AnimationDirection.NORMAL || direction === AnimationDirection.REVERSE;
  return isPlayedBack ? null : `${DIRECTION}: a scroll-linked animation runs forwards or in reverse; write normal or reverse (found "${direction}")`;
}

function hasKeyframeEasing(tracks: readonly Track[]) {
  return tracks.some(track => track.frames.some(frame => {
    const parsed = frame.easing === null ? null : parseEasing(frame.easing);
    return parsed !== null && !isLinear(parsed);
  }));
}

type LinkingTimeline = Exclude<TimelineRef, { kind: typeof TimelineKind.AUTO | typeof TimelineKind.NONE }>;

// The fault of a linked item once its parts are read, or null.
function linkedTracksFault({ timeline, points, tracks, name }: {
  timeline: LinkingTimeline;
  points: readonly RangePoint[];
  tracks: readonly Track[];
  name: string;
}) {
  const isScroll = timeline.kind === TimelineKind.SCROLL;
  const hasName = points.some(point => point.name !== null);
  const isNameMisplaced = isScroll && hasName;
  if (isNameMisplaced) {
    return `${RANGE}: a range name (cover, entry, exit...) belongs to a view timeline; scroll() takes a length or a percentage of the scroll range`;
  }

  const hasPart = tracks.some(track => track.frames.some(frame => frame.range !== undefined));
  const isPartMisplaced = isScroll && hasPart;
  if (isPartMisplaced) {
    return `@keyframes ${name}: a key frame in a named part (entry 25%) belongs to a view timeline; give the animation animation-timeline: view()`;
  }

  if (hasKeyframeEasing(tracks)) {
    return `@keyframes ${name}: a scroll-linked animation maps the scroll position straight onto its key frames; remove the animation-timing-function of its key frames`;
  }

  const { unsupported } = linkedTracksOf(tracks);
  return unsupported.length === 0 ? null : `${TIMELINE}: @keyframes ${name} animates ${unsupported.join(", ")}, which Composition cannot drive from a scroll position (it drives ${LINKABLE}); animate those with a time-based animation`;
}

// One animation of the list linked to a timeline, or null where it has a fault.
/** The scroll or view link of an animation. */
export function linkOf({ input, i, name, timeline }: {
  input: GroupInput;
  i: number;
  name: string;
  timeline: LinkingTimeline;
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
  const direction = keywordItem({
    ...item,
    member: DIRECTION,
    choices: DIRECTIONS
  });
  const iterations = iterationItem(item);
  const start = rangeItem({
    ...item,
    member: RANGE_START
  });
  const end = rangeItem({
    ...item,
    member: RANGE_END
  });
  const isResolved = tracks !== null && easing !== null && direction !== null && start !== null && end !== null;
  const isPlayed = isResolved && tracks.length > 0;
  if (!isPlayed) {
    return null;
  }

  const reporter = readerOf({
    input,
    member: TIMELINE
  });
  const fault = linkFault({
    easing,
    direction,
    iterations
  }) ?? linkedTracksFault({
    timeline,
    points: [start.point, end.point].flatMap(point => point === null ? [] : [point]),
    tracks,
    name
  });
  const hasFault = fault !== null;
  if (hasFault) {
    return reporter.error(fault);
  }

  return {
    timeline,
    start: start.point,
    end: end.point,
    isReversed: direction === AnimationDirection.REVERSE,
    tracks: linkedTracksOf(tracks).linked
  } satisfies LinkedAnimation;
}

/** Whether a timeline links an animation to scrolling. */
export function isLinking(timeline: TimelineRef | null): timeline is LinkingTimeline {
  return timeline !== null && timeline.kind !== TimelineKind.AUTO && timeline.kind !== TimelineKind.NONE;
}
