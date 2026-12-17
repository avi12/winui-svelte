import { TrackKind } from "#src/css/translate/animation/tracks/track-values.js";
import type { Declaration, Keyframes, KeyframeStep, SourcePosition } from "#src/css/translate/types.js";
import { identityOf, NO_POSITION, VALUES } from "#src/css/translate/animation/tracks/track-values.js";
import { parseEasing } from "./easing.ts";
import { VISIBILITY_PROPERTY, VISIBLE } from "./discrete-properties.ts";

/** One value of a track at an offset of the animation, with the easing it starts. */
export interface TrackFrame {
  offset: number;
  /** A number for a Double, `#AARRGGBB` for a Color, a WinUI member name (`Italic`, `False`) for a discrete one. */
  value: number | string;
  /** The `animation-timing-function` the keyframe itself set, or null for the animation's. */
  easing: string | null;
}

/** One WinUI property an animation drives, with the keyframes that set it. */
export interface Track {
  /** The `Storyboard.TargetProperty` path. */
  target: string;
  kind: TrackKind;
  frames: TrackFrame[];
  /** For a color, the brush property of the element that must be a brush of its own to animate. */
  brush: string | null;
  /** Whether the path goes through the element's RenderTransform, which must be a CompositeTransform. */
  isTransform: boolean;
}

/** The value one declaration gives a track. */
export interface TrackValue {
  key: string;
  target: string;
  kind: TrackKind;
  value: number | string;
  brush?: string;
  isTransform?: boolean;
}

type Report = (input: {
  message: string;
  at: SourcePosition;
}) => void;

const TIMING_FUNCTION = "animation-timing-function";

const ANIMATED = "WinUI animates opacity, width, height, colors, translate, scale, rotate, transform, display and any keyword property";

function trackOf({ tracks, entry }: {
  tracks: Map<string, Track>;
  entry: TrackValue;
}) {
  const track = tracks.get(entry.key) ?? {
    target: entry.target,
    kind: entry.kind,
    frames: [],
    brush: entry.brush ?? null,
    isTransform: entry.isTransform ?? false
  } satisfies Track;
  tracks.set(entry.key, track);
  return track;
}

// The values one declaration of a keyframe sets, or null after reporting why it cannot.
function declarationValues({ declaration, keyframes, report }: {
  declaration: Declaration;
  keyframes: Keyframes;
  report: Report;
}) {
  const read = VALUES.get(declaration.property);
  function fail(message: string) {
    report({
      message: `@keyframes ${keyframes.name}: ${message}`,
      at: declaration.at
    });
    return null;
  }

  return read === undefined ? fail(`${declaration.property} cannot be animated (${ANIMATED})`) : read({
    declaration,
    fail
  });
}

// Adds one keyframe's values to the tracks; false after a fault.
function addStep({ keyframes, step, tracks, report }: {
  keyframes: Keyframes;
  step: KeyframeStep;
  tracks: Map<string, Track>;
  report: Report;
}) {
  const timing = step.declarations.findLast(declaration => declaration.property === TIMING_FUNCTION);
  const easing = timing?.value ?? null;
  const isEasingInvalid = easing !== null && parseEasing(easing) === null;
  if (isEasingInvalid) {
    report({
      message: `${TIMING_FUNCTION}: expected a timing function, found "${easing}"`,
      at: timing?.at ?? NO_POSITION
    });
  }

  let isValid = !isEasingInvalid;
  for (const declaration of step.declarations.filter(each => each.property !== TIMING_FUNCTION)) {
    const values = declarationValues({
      declaration,
      keyframes,
      report
    });
    isValid &&= values !== null;
    for (const entry of values ?? []) {
      const track = trackOf({
        tracks,
        entry
      });
      track.frames = track.frames.filter(frame => frame.offset !== step.offset);
      track.frames.push({
        offset: step.offset,
        value: entry.value,
        easing
      });
    }
  }

  return isValid;
}

// As CSS steps display and visibility: the visible value holds through an interval that has it at either end, so
// a hide lands at the end of the fade and a show at its start.
function showBeforeAppearing(track: Track) {
  for (const [i, frame] of track.frames.entries()) {
    const isBeforeVisible = track.frames[i + 1]?.value === VISIBLE;
    if (isBeforeVisible) {
      frame.value = VISIBLE;
    }
  }
}

// Any other keyword property flips at the middle of an interval whose ends differ.
function flipAtMidpoint(track: Track) {
  track.frames = track.frames.flatMap((frame, i) => {
    const next = track.frames[i + 1];
    const isChange = next !== undefined && next.value !== frame.value;
    return isChange ? [frame, {
      offset: (frame.offset + next.offset) / 2,
      value: next.value,
      easing: null
    }] : [frame];
  });
}

// A transform track that starts after 0% or ends before 100% returns to, or starts from, the neutral value.
function completeEnds(track: Track) {
  const neutral = identityOf(track.target);
  const first = track.frames[0];
  const last = track.frames.at(-1);
  if (neutral === undefined || first === undefined || last === undefined) {
    return;
  }

  if (first.offset > 0) {
    track.frames.unshift({
      offset: 0,
      value: neutral,
      easing: null
    });
  }

  if (last.offset < 1) {
    track.frames.push({
      offset: 1,
      value: neutral,
      easing: null
    });
  }
}

/**
 * The WinUI properties an `@keyframes` rule drives, each with its values at the
 * offsets that set it. Every keyframe property WinUI cannot animate is reported
 * through `report`, with the position of its declaration; the result is null then.
 */
export function tracksOf({ keyframes, report }: {
  keyframes: Keyframes;
  report: Report;
}) {
  const tracks = new Map<string, Track>();
  const results = keyframes.steps.map(step => addStep({
    keyframes,
    step,
    tracks,
    report
  }));
  for (const track of tracks.values()) {
    track.frames.sort((first, second) => first.offset - second.offset);
    completeEnds(track);
    const isVisibility = track.target === VISIBILITY_PROPERTY;
    if (isVisibility) {
      showBeforeAppearing(track);
    }

    const isFlipping = track.kind === TrackKind.DISCRETE && !isVisibility;
    if (isFlipping) {
      flipAtMidpoint(track);
    }
  }

  return results.includes(false) ? null : [...tracks.values()];
}
