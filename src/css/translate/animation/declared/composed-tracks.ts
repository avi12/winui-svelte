import type { Track, TrackFrame } from "#src/css/translate/animation/animation-tracks.js";
import { VALUES } from "#src/css/translate/animation/tracks/track-values.js";
import { type Amount, combinedAmount, componentOf } from "#src/css/translate/animation/tracks/transform-values.js";
import { COMPOSITION } from "./animation-members.ts";
import type { GroupInput } from "#src/css/translate/engine/property-kit.js";
import type { Reader } from "#src/css/parse/syntax/reader.js";
import { animatedProperties } from "#src/css/translate/transform/animated-transform.js";
import { isPlacedByMove } from "#src/css/translate/transform/solid-provider.js";

// An animated transform takes the element's RenderTransform, so what the rules
// say of `transform` is carried into the animation: the value the element is at
// outside the animation and where a keyframe is left out, and what
// `animation-composition` adds the key frames to. `translate`, and a `transform`
// that only moves by a percentage, stay on the element's Translation beside it,
// so they are taken off what the key frames replace.

/** How the key frames meet the element's own value. */
export const AnimationComposition = {
  REPLACE: "replace",
  ADD: "add",
  ACCUMULATE: "accumulate"
} as const;

/** One of the values in `AnimationComposition`. */
export type AnimationComposition = (typeof AnimationComposition)[keyof typeof AnimationComposition];

/** What a component of the transform is by the rules: an amount in its unit and a share of the element's size. */
type RestingAmounts = ReadonlyMap<string, Amount>;

const TRANSFORM = "transform";
const TRANSLATE = "translate";
const OPACITY = "Opacity";
const SCALE_PREFIX = "Scale";
const OWN_PROPERTIES = new Map([
  [OPACITY, "opacity"],
  ["Width", "width"],
  ["Height", "height"]
]);

function amountsOf({ input, property }: {
  input: GroupInput;
  property: string;
}) {
  const declaration = input.computed.get(property);
  const values = declaration === undefined ? null : VALUES.get(property)?.({
    declaration,
    fail: () => null
  });
  return new Map((values ?? []).map(({ key, value, share = 0 }) => [key, {
    value: Number(value),
    share
  } satisfies Amount]));
}

function negated({ value, share }: Amount) {
  return {
    value: -value,
    share: -share
  } satisfies Amount;
}

/** What the rules say of the element, as each composition needs it. */
interface Resting {
  /** What `transform` sets of each component. */
  readonly transform: RestingAmounts;
  /** What `translate` sets, which stays on the element's Translation. */
  readonly translate: RestingAmounts;
  /** Whether `transform` is on the Translation too. */
  readonly isMoveKept: boolean;
  /** The properties the key frames set. */
  readonly animated: ReadonlySet<string>;
}

function together({ name, amounts, isAccumulated }: {
  name: string;
  amounts: readonly Amount[];
  isAccumulated: boolean;
}) {
  const isScale = name.startsWith(SCALE_PREFIX);
  let total: Amount = {
    value: isScale ? 1 : 0,
    share: 0
  };
  for (const second of amounts) {
    total = isScale && isAccumulated ? {
      value: total.value + second.value - 1,
      share: 0
    } : combinedAmount({
      name,
      first: total,
      second
    });
  }

  return total;
}

// The amount the CompositeTransform must hold for the component to be what CSS says: `translate`, the
// `transform` and the keyframe together, less what the element's Translation holds already.
function composedAmount({ name, amount, isImplicit, resting, composition }: {
  name: string;
  amount: Amount;
  /** Whether the keyframe is one CSS fills in, at the element's own value. */
  isImplicit: boolean;
  resting: Resting;
  composition: AnimationComposition;
}) {
  const own = resting.transform.get(name);
  const moved = resting.translate.get(name);
  const isOwnWhole = isImplicit || composition !== AnimationComposition.REPLACE;
  const isMoveWhole = isOwnWhole || !resting.animated.has(TRANSLATE);
  const isListWhole = isOwnWhole || !resting.animated.has(TRANSFORM);
  const total = together({
    name,
    amounts: [isMoveWhole ? moved : undefined, isListWhole ? own : undefined, isImplicit ? undefined : amount].filter(each => each !== undefined),
    isAccumulated: composition === AnimationComposition.ACCUMULATE
  });
  const kept = [moved, resting.isMoveKept ? own : undefined].filter(each => each !== undefined);
  return together({
    name,
    amounts: [total, ...kept.map(negated)],
    isAccumulated: false
  });
}

function composedFrame({ frame, amount: { value, share } }: {
  frame: TrackFrame;
  amount: Amount;
}) {
  return {
    offset: frame.offset,
    easing: frame.easing,
    value,
    ...share === 0 ? {} : { share }
  } satisfies TrackFrame;
}

function composedTransform({ track, name, resting, composition }: {
  track: Track;
  name: string;
  resting: Resting;
  composition: AnimationComposition;
}) {
  return {
    ...track,
    frames: track.frames.map(frame => composedFrame({
      frame,
      amount: composedAmount({
        name,
        amount: {
          value: Number(frame.value),
          share: frame.share ?? 0
        },
        isImplicit: frame.isImplicit === true,
        resting,
        composition
      })
    }))
  } satisfies Track;
}

// An opacity or a size added to the one the rules write; null where there is nothing to add to.
function addedToOwn({ track, input }: {
  track: Track;
  input: GroupInput;
}) {
  const property = OWN_PROPERTIES.get(track.target);
  const own = property === undefined ? undefined : amountsOf({
    input,
    property
  }).get(track.target);
  const base = own?.value ?? (track.target === OPACITY ? 1 : null);
  const hasNoBase = property === undefined || base === null;
  return hasNoBase ? null : {
    ...track,
    frames: track.frames.map(frame => ({
      ...frame,
      value: Number(frame.value) + base
    }))
  } satisfies Track;
}

/**
 * The tracks of an animation with the element's own values worked in: what
 * `animation-composition` adds them to, and the keyframes CSS fills in; null
 * after reporting what cannot be added up.
 */
export function composedTracks({ input, tracks, composition, reader }: {
  input: GroupInput;
  tracks: readonly Track[];
  composition: AnimationComposition;
  reader: Reader;
}) {
  const resting: Resting = {
    transform: amountsOf({
      input,
      property: TRANSFORM
    }),
    translate: amountsOf({
      input,
      property: TRANSLATE
    }),
    isMoveKept: isPlacedByMove(input),
    animated: animatedProperties(input)
  };
  const composed: Track[] = [];
  for (const track of tracks) {
    const name = componentOf(track.target);
    const isTransform = name !== undefined;
    const isReplacing = composition === AnimationComposition.REPLACE;
    if (isTransform) {
      composed.push(
        composedTransform({
          track,
          name,
          resting,
          composition
        })
      );
      continue;
    }

    const result = isReplacing ? track : addedToOwn({
      track,
      input
    });
    const isRefused = result === null;
    if (isRefused) {
      return reader.error(`${COMPOSITION}: ${composition} has nothing to add to for ${track.target} (WinUI adds up opacity, a width or height the rules write in px, and transforms); write replace`);
    }

    composed.push(result);
  }

  return composed;
}

/** What the element's `transform` leaves its RenderTransform at while an animation has it. */
export function restingTransform(input: GroupInput) {
  return isPlacedByMove(input) ? new Map<string, Amount>() : amountsOf({
    input,
    property: TRANSFORM
  });
}
