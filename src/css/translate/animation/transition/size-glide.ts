import { TrackKind } from "#src/css/translate/animation/tracks/track-values.js";
import type { GroupInput, WriteContext } from "#src/css/translate/engine/property-kit.js";
import { fromToTrack, runTrack, timingTail, writeOf } from "./storyboard-transition.ts";

/** The value of `interpolate-size` that lets a size transition run to and from `auto`. */
const ALLOW_KEYWORDS = "allow-keywords";

/** The property that opts a size transition into keywords, as on the web. */
export const INTERPOLATE_SIZE = "interpolate-size";

// A change smaller than this is rounding, not content
const MINIMUM_CHANGE = 0.5;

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
  /** Ends the running glide: stops its Storyboard and gives the size back to the rules. */
  end: (() => void) | null;
}

const resolved = new Map<string, Glide>();

const states = new WeakMap<object, Map<string, GlideState>>();

/** The write target of a size's glide. */
export function glideTargetOf(member: string) {
  return `${member}-glide`;
}

/** What a size transition's warning says to do when its values are not lengths the rules write. */
export const GLIDE_REMEDY = `; add \`${INTERPOLATE_SIZE}: ${ALLOW_KEYWORDS}\` to glide to and from auto, and to a size set inline or by the content`;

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
    end: null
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

// A glide cut short (the rule changed, or the element goes) starts the next one where it was
function settle({ context, axis, state }: {
  context: WriteContext;
  axis: GlideAxis;
  state: GlideState;
}) {
  const { end } = state;
  if (end === null) {
    return;
  }

  state.shown = sizeOf({
    context,
    axis
  });
  end();
}

/**
 * Glides the element's size whenever its layout changes it. SizeChanged comes
 * while WinUI lays out, before the frame is drawn: the old size is held there
 * as the element's own value (so the layout runs again at it, and the new size
 * is never drawn), and a Storyboard runs the size from the old one to the new.
 * When it completes, the size is given back to the rules, so `auto` stays
 * `auto`. A change the rules make (`height: 0` to `auto`) and one the content
 * makes (an expander's item that comes) glide alike; the first layout does not.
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
    const isGliding = state.end !== null;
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

    const release = context.native.hold({
      control: context.control,
      property: axis.target,
      value: from
    });
    let stop: (() => void) | null = null;
    function end() {
      state.end = null;
      release();
      stop?.();
    }

    state.end = end;
    stop = runTrack({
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
      // The content may have changed while it glided: what it is now glides next
      onCompleted() {
        const isCurrent = state.end === end;
        if (isCurrent) {
          end();
          follow();
        }
      }
    });
  }

  const unsubscribe = context.native.subscribe(context.control, "SizeChanged", follow);
  // Loaded comes after the first layout, and for a collapsed element, which has
  // none: one that shows later glides from nothing
  const unsubscribeLoaded = context.native.subscribe(context.control, "Loaded", () => {
    state.isLaidOut = true;
  });
  return () => {
    unsubscribe?.();
    unsubscribeLoaded?.();
    settle({
      context,
      axis,
      state
    });
  };
}
