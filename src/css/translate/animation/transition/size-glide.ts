import { TrackKind } from "#src/css/translate/animation/tracks/track-values.js";
import { AnimationFill } from "#src/css/translate/animation/animation-xaml.js";
import type { GroupInput, WriteContext } from "#src/css/translate/engine/property-kit.js";
import { fromToTrack, runTrack, timingTail, writeOf } from "./storyboard-transition.ts";

/** The value of `interpolate-size` that lets a size transition run to and from `auto`. */
const ALLOW_KEYWORDS = "allow-keywords";

/** The property that opts a size transition into keywords, as on the web. */
export const INTERPOLATE_SIZE = "interpolate-size";

// A change smaller than this is rounding, not content
const MINIMUM_CHANGE = 0.5;

// The last frame of a glide may lay out a hair before its end
const FRAME_MILLISECONDS = 16;

interface GlideAxis {
  /** The WinUI property the Storyboard runs. */
  readonly target: string;
  /** The property that reads the laid-out size. */
  readonly actual: string;
}

/** The sizes that glide between `auto` and a length. */
export const GLIDE_AXES = new Map<string, GlideAxis>([
  ["height", {
    target: "Height",
    actual: "actualHeight"
  }],
  ["width", {
    target: "Width",
    actual: "actualWidth"
  }]
]);

interface Glide {
  /** The size the rule set, so a change of it is a new write. */
  readonly written: string;
  readonly durationMs: number;
  readonly delayMs: number;
  readonly easing: string;
}

interface GlideState {
  shown: number;
  isLaidOut: boolean;
  endsAt: number;
  stop: (() => void) | null;
}

const resolved = new Map<string, Glide>();

const states = new WeakMap<object, Map<string, GlideState>>();

/** The write target of a size's glide. */
export function glideTargetOf(member: string) {
  return `${member}-glide`;
}

/** Whether the rules that apply opt the element's sizes into transitions to and from keywords. */
export function isKeywordSizing(input: GroupInput) {
  return input.computed.get(INTERPOLATE_SIZE)?.value.trim().toLowerCase() === ALLOW_KEYWORDS;
}

// `height 260ms cubic-bezier(...)` under `interpolate-size: allow-keywords`
/** The write that makes an element's size glide. */
export function glideWrite({ input, member, durationMs, rest }: {
  input: GroupInput;
  member: string;
  durationMs: number;
  rest: readonly string[];
}) {
  const { easing, delayMs } = timingTail({
    reader: input.reading("transition"),
    rest,
    accepted: [],
    takes: `a ${member} transition takes a duration, a timing function and a delay`
  });
  return writeOf({
    registry: resolved,
    target: glideTargetOf(member),
    transition: {
      written: input.computed.get(member)?.value.trim() ?? "auto",
      durationMs,
      delayMs,
      easing
    }
  });
}

function stateOf({ context, member, axis }: {
  context: WriteContext;
  member: string;
  axis: GlideAxis;
}) {
  const byMember = states.get(context.control) ?? new Map<string, GlideState>();
  states.set(context.control, byMember);
  const existing = byMember.get(member);
  if (existing !== undefined) {
    return existing;
  }

  const shown = sizeOf({
    context,
    axis
  });
  const state: GlideState = {
    shown,
    isLaidOut: shown > 0 || context.native.read({
      control: context.control,
      property: "isLoaded"
    }) === true,
    endsAt: 0,
    stop: null
  };
  byMember.set(member, state);
  return state;
}

function sizeOf({ context, axis }: {
  context: WriteContext;
  axis: GlideAxis;
}) {
  const size = context.native.read({
    control: context.control,
    property: axis.actual
  });
  return typeof size === "number" ? size : 0;
}

// A glide cut short (the rule changed, or the element goes) leaves the size where it was
function settle({ context, axis, state }: {
  context: WriteContext;
  axis: GlideAxis;
  state: GlideState;
}) {
  const isGliding = state.stop !== null;
  if (!isGliding) {
    return;
  }

  state.shown = sizeOf({
    context,
    axis
  });
  state.stop?.();
  state.stop = null;
  state.endsAt = 0;
}

/**
 * Glides the element's size whenever its layout changes it: WinUI lays it out
 * at the new size, and a Storyboard runs the size from the old one to the new
 * and gives the property back at the end, so `auto` stays `auto`. A change
 * the rules make (`height: 0` to `auto`) and one the content makes (an
 * expander that opens) glide alike; the first layout does not.
 */
export function animateGlide({ context, member }: {
  context: WriteContext;
  member: string;
}) {
  const glide = resolved.get(context.value);
  const axis = GLIDE_AXES.get(member);
  const isUnknown = glide === undefined || axis === undefined;
  if (isUnknown) {
    return null;
  }

  const state = stateOf({
    context,
    member,
    axis
  });

  function follow() {
    const isGliding = Date.now() < state.endsAt;
    if (isGliding || axis === undefined || glide === undefined) {
      return;
    }

    const next = sizeOf({
      context,
      axis
    });
    const from = state.shown;
    state.shown = next;

    if (!state.isLaidOut) {
      state.isLaidOut = true;
      return;
    }

    const isUnchanged = Math.abs(next - from) < MINIMUM_CHANGE;
    if (isUnchanged) {
      return;
    }

    state.stop?.();
    state.stop = runTrack({
      context,
      name: glideTargetOf(member),
      timing: glide,
      track: fromToTrack({
        target: axis.target,
        kind: TrackKind.DOUBLE,
        brush: null,
        from,
        to: next
      }),
      brushes: [],
      fill: AnimationFill.NONE
    });
    state.endsAt = Date.now() + glide.delayMs + glide.durationMs - FRAME_MILLISECONDS;
  }

  const unsubscribe = context.native.subscribe(context.control, "SizeChanged", follow);
  return () => {
    unsubscribe?.();
    settle({
      context,
      axis,
      state
    });
  };
}
