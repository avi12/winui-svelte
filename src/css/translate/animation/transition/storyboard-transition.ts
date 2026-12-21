import { TrackKind } from "#src/css/translate/animation/tracks/track-values.js";
import type { Reader } from "#src/css/parse/syntax/reader.js";
import { parseLength, parseMilliseconds } from "#src/css/parse/math/values.js";
import { parseEasing } from "#src/css/translate/animation/easing.js";
import { type GroupInput, OUTPUT_WRITE, type WriteContext } from "#src/css/translate/engine/property-kit.js";
import type { Track } from "#src/css/translate/animation/animation-tracks.js";
import { AnimationDirection, AnimationFill, storyboardXaml } from "#src/css/translate/animation/animation-xaml.js";
import { parseColor } from "#src/css/parse/color/colors.js";

export const DEFAULT_EASING = "ease";

const MILLISECONDS_PER_SECOND = 1000;

const DURATION_FRACTION_DIGITS = 3;

/** A duration in the XAML form. */
export function duration(milliseconds: number) {
  const seconds = (milliseconds / MILLISECONDS_PER_SECOND).toFixed(DURATION_FRACTION_DIGITS);
  return `0:0:${seconds}`;
}

interface StoryboardProperty {
  kind: TrackKind;
  target: string;
  brush: string | null;
}

// What a Storyboard animates because WinUI has no implicit transition for it: a Double, or the Color of a brush.
export const STORYBOARD_PROPERTIES = new Map<string, StoryboardProperty>([
  ["border-color", {
    kind: TrackKind.COLOR,
    target: "BorderBrush.(SolidColorBrush.Color)",
    brush: "borderBrush"
  }],
  ["color", {
    kind: TrackKind.COLOR,
    target: "Foreground.(SolidColorBrush.Color)",
    brush: "foreground"
  }],
  ...[
    ["width", "Width"],
    ["height", "Height"],
    ["min-width", "MinWidth"],
    ["min-height", "MinHeight"],
    ["max-width", "MaxWidth"],
    ["max-height", "MaxHeight"],
    ["font-size", "FontSize"],
    // Only when the transition names a timing function, which WinUI's implicit opacity transition cannot take
    ["opacity", "Opacity"]
  ].map(([member = "", target = ""]) => [member, {
    kind: TrackKind.DOUBLE,
    target,
    brush: null
  }] as const)
]);

interface StoryboardTransition {
  value: number | string;
  durationMs: number;
  delayMs: number;
  easing: string;
}

// The value each element last had for a target (the one a change is animated from).
const lastValues = new WeakMap<object, Map<string, number | string>>();

// What each write's text stands for (the write's value is a string), as the animation group does.
const resolved = new Map<string, StoryboardTransition>();

/** The storyboard target of a property. */
export function targetOf(member: string) {
  return `${member}-transition`;
}

/** Remembers a value and returns the one before it. */
export function swapLastValue({ control, key, value }: {
  control: object;
  key: string;
  value: number | string;
}) {
  const lasts = lastValues.get(control) ?? new Map<string, number | string>();
  lastValues.set(control, lasts);
  const previous = lasts.get(key);
  lasts.set(key, value);
  return previous;
}

/** The write that runs a storyboard. */
export function writeOf<T>({ registry, target, transition }: {
  registry: Map<string, T>;
  target: string;
  transition: T;
}) {
  const value = JSON.stringify(transition);
  registry.set(value, transition);
  return [{
    kind: OUTPUT_WRITE,
    target,
    value
  } as const];
}

// The easing and delay that follow a duration; a word that is neither (or one of `accepted`) is warned about.
/** The XAML attributes of a transition's timing. */
export function timingTail({ reader, rest, accepted, takes }: {
  reader: Reader;
  rest: readonly string[];
  accepted: readonly string[];
  takes: string;
}) {
  const delays = rest.map(parseMilliseconds).filter(delay => delay !== null);
  const unread = rest.filter(word => {
    const isRead = accepted.includes(word) || parseEasing(word) !== null || parseMilliseconds(word) !== null;
    return !isRead;
  });
  const hasUnread = unread.length > 0;
  if (hasUnread) {
    reader.warn(`transition: "${unread.join(" ")}" ignored (${takes})`);
  }

  return {
    easing: rest.find(word => parseEasing(word) !== null) ?? DEFAULT_EASING,
    delayMs: delays[0] ?? 0
  };
}

/** The key frames of one transition. */
export function runTrack({ context, name, timing, track, brushes, fill = AnimationFill.FORWARDS, onCompleted }: {
  context: WriteContext;
  name: string;
  /** Called once the track has run to its end. */
  onCompleted?: () => void;
  /** Whether the end value is held (the default) or given back to the property's own value. */
  fill?: AnimationFill;
  timing: {
    durationMs: number;
    delayMs: number;
    easing: string;
  };
  track: Track;
  brushes: {
    property: string;
    color: string;
  }[];
}) {
  const { control, native } = context;
  const xaml = storyboardXaml({
    name,
    ...timing,
    iterations: 1,
    direction: AnimationDirection.NORMAL,
    fill,
    isPaused: false,
    tracks: [track]
  });
  return native.animate({
    control,
    storyboards: [{
      xaml,
      isPaused: false
    }],
    hasTransform: false,
    brushes,
    ...onCompleted !== undefined && {
      onCompleted
    }
  });
}

/** A transition from one value to another. */
export function fromToTrack({ target, kind, brush, from, to }: {
  target: string;
  kind: TrackKind;
  brush: string | null;
  from: number | string;
  to: number | string;
}) {
  return {
    target,
    kind,
    brush,
    isTransform: false,
    frames: [
      {
        offset: 0,
        value: from,
        easing: null
      },
      {
        offset: 1,
        value: to,
        easing: null
      }
    ]
  } satisfies Track;
}

/** The one property that runs as a Storyboard only when its transition is eased. */
export const EASED_OPACITY = "opacity";

const PERCENT = 100;

/** `0.4` or `40%`, as an opacity is written; null for anything else. */
export function parseOpacity(text: string) {
  const isPercent = text.endsWith("%");
  const number = Number(isPercent ? text.slice(0, -1) : text);
  const isNumber = text !== "" && Number.isFinite(number);
  if (!isNumber) {
    return null;
  }

  return isPercent ? number / PERCENT : number;
}

// The value a rule set for the property: a color written out, or a length in px.
function writtenValue({ input, member, kind }: {
  input: GroupInput;
  member: string;
  kind: TrackKind;
}) {
  const text = (input.computed.get(member)?.value ?? "").trim();
  if (kind === TrackKind.COLOR) {
    return parseColor(text);
  }

  return member === EASED_OPACITY ? parseOpacity(text) : parseLength(text);
}

// What a property's values must be written as, for its warning
function writtenKindOf({ member, kind }: {
  member: string;
  kind: TrackKind | undefined;
}) {
  if (kind === TrackKind.COLOR) {
    return "colors written out (hex, rgb(), a name)";
  }

  return member === EASED_OPACITY ? "numbers" : "lengths written in px";
}

// `border-color 1s ease-out 50ms`: a timing function and a delay may follow the duration.
/** The storyboard that animates one property. */
export function storyboardWrite({ input, member, durationMs, rest, remedy = "" }: {
  input: GroupInput;
  member: string;
  durationMs: number;
  rest: readonly string[];
  /** What the warning adds when the values are not written out: how to animate them anyway. */
  remedy?: string;
}) {
  const reader = input.reading("transition");
  const spec = STORYBOARD_PROPERTIES.get(member);
  const value = spec === undefined ? null : writtenValue({
    input,
    member,
    kind: spec.kind
  });
  const isValueMissing = value === null;
  if (isValueMissing) {
    const written = writtenKindOf({
      member,
      kind: spec?.kind
    });
    reader.warn(`transition: ${member} is animated between ${written} in the ${member} of the rules that apply; ignored${remedy}`);
    return [];
  }

  const { easing, delayMs } = timingTail({
    reader,
    rest,
    accepted: [],
    takes: `a ${member} transition takes a duration, a timing function and a delay`
  });
  return writeOf({
    registry: resolved,
    target: targetOf(member),
    transition: {
      value,
      durationMs,
      delayMs,
      easing
    }
  });
}

// When the property changes, a Storyboard runs it from the old value to the new one.
/** Lowers a transition that needs a storyboard. */
export function animateStoryboard({ context, member }: {
  context: WriteContext;
  member: string;
}) {
  const transition = resolved.get(context.value);
  const spec = STORYBOARD_PROPERTIES.get(member);
  const isUnknown = transition === undefined || spec === undefined;
  if (isUnknown) {
    return null;
  }

  const { value: to, durationMs, delayMs, easing } = transition;
  const from = swapLastValue({
    control: context.control,
    key: member,
    value: to
  });
  const isUnchanged = from === undefined || from === to;
  if (isUnchanged) {
    return null;
  }

  const brush = spec.kind === TrackKind.COLOR ? spec.brush : null;
  return runTrack({
    context,
    name: targetOf(member),
    timing: {
      durationMs,
      delayMs,
      easing
    },
    track: fromToTrack({
      target: spec.target,
      kind: spec.kind,
      brush: spec.brush,
      from,
      to
    }),
    brushes: brush === null ? [] : [{
      property: brush,
      color: String(from)
    }]
  });
}
