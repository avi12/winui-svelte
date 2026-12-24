import { type GroupInput, type Output, OUTPUT_WRITE, type PropertyGroup, type WriteContext } from "#src/css/translate/engine/property-kit.js";
import { isOnVisual } from "#src/css/translate/transform/solid-provider.js";
import { isDrawnOnVisual } from "#src/css/translate/engine/visual-members.js";
import type { Reader } from "#src/css/parse/syntax/reader.js";
import { areTransformsEased, EASED_PROPERTIES, easedOutputs } from "#src/css/translate/animation/transition/eased-transition.js";
import { ALL, expandTransition, TRANSITION, TRANSITION_MEMBERS, transitionEntries } from "#src/css/translate/animation/transition/transition-list.js";
import type { TransitionEntry } from "#src/css/translate/animation/transition/transition-list.js";
import { animateStoryboard, DEFAULT_EASING, duration, EASED_OPACITY, isAnimatable, parseOpacity, STORYBOARD_PROPERTIES, storyboardWrite, targetOf } from "#src/css/translate/animation/transition/storyboard-transition.js";
import { DISCRETE_MEMBERS, DISCRETE_WINUI_PROPERTIES } from "./discrete-properties.ts";
import { animateGlide, GLIDE_AXES, GLIDE_REMEDY, glideTargetOf, glideWrite, INTERPOLATE_SIZE, isKeywordSizing } from "#src/css/translate/animation/transition/size-glide.js";
import { animateDiscrete, discreteTargetOf, discreteWrite } from "#src/css/translate/animation/transition/discrete-transition.js";

/** WinUI animates these properties by an implicit transition set on them. */
const TRANSITION_TARGETS = new Map<string, [string, string][]>([
  ["opacity", [["OpacityTransition", "ScalarTransition"]]],
  ["translate", [["TranslationTransition", "Vector3Transition"]]],
  ["scale", [["ScaleTransition", "Vector3Transition"]]],
  ["rotate", [["RotationTransition", "ScalarTransition"]]],
  ["background", [["BackgroundTransition", "BrushTransition"]]],
  ["background-color", [["BackgroundTransition", "BrushTransition"]]],
  // The Z of Translation is a ThemeShadow's depth: the shadow's elevation animates with it.
  ["box-shadow", [["TranslationTransition", "Vector3Transition"]]],
  ["-winui-elevation", [["TranslationTransition", "Vector3Transition"]]],
  // A transform list of translate, rotate and scale is lowered to the properties
  // of those names (transform-properties.ts), which these animate.
  ["transform", [
    ["TranslationTransition", "Vector3Transition"],
    ["ScaleTransition", "Vector3Transition"],
    ["RotationTransition", "ScalarTransition"]
  ]]
]);

// What `all` stands for of the properties WinUI has an implicit transition for; the rest come from what the rules set.
const IMPLICIT_MEMBERS = ["opacity", "translate", "scale", "rotate"];
const BACKGROUND = "background-color";

// An opacity with a timing function, between opacities the rules write, runs
// as a Storyboard; otherwise as WinUI's implicit transition, which takes a duration only
function isImplicitOpacity({ input, entry }: {
  input: GroupInput;
  entry: TransitionEntry;
}) {
  const isEased = entry.easing !== null;
  const hasWrittenOpacity = parseOpacity(input.computed.get(EASED_OPACITY)?.value.trim() ?? "") !== null;
  return entry.name === EASED_OPACITY && !(isEased && hasWrittenOpacity);
}

/** One entry of the list and the reader its warnings go to. */
interface EntryInput {
  input: GroupInput;
  reader: Reader;
  entry: TransitionEntry;
}

// The writes of a size that glides to and from auto, or of a Storyboard; null when the property is neither
function storyboardOutputs({ input, reader, entry }: EntryInput) {
  const { name } = entry;
  const isGlide = GLIDE_AXES.has(name) && isKeywordSizing(input);
  if (isGlide) {
    return glideWrite({
      input,
      entry
    });
  }

  const isStoryboard = STORYBOARD_PROPERTIES.has(name) && !isImplicitOpacity({
    input,
    entry
  });
  return isStoryboard ? storyboardWrite({
    input,
    reader,
    entry,
    ...GLIDE_AXES.has(name) && {
      remedy: GLIDE_REMEDY
    }
  }) : null;
}

function discreteOutputs({ input, reader, entry }: EntryInput) {
  if (entry.isDiscreteAllowed) {
    return discreteWrite({
      input,
      entry
    });
  }

  reader.warn(`transition: ${entry.name} steps instead of blending: add allow-discrete to hold the old value for the duration; ignored`);
  return [];
}

function implicitOutputs({ reader, entry }: Omit<EntryInput, "input">) {
  const { name, easing, delayMs, durationMs } = entry;
  const targets = TRANSITION_TARGETS.get(name);
  const isTargetsMissing = targets === undefined;
  if (isTargetsMissing) {
    reader.warn(`transition: ${name} cannot be animated (WinUI animates opacity, translate, scale, rotate, background, color, border-color, width, height, font-size, a shadow's depth, and display or any keyword property with allow-discrete); ignored`);
    return [];
  }

  const names = targets.map(([target]) => target);
  const isEased = areTransformsEased() && (easing !== null || delayMs !== 0) && names.every(target => EASED_PROPERTIES.some(eased => eased.target === target));
  if (isEased) {
    return easedOutputs({
      entry,
      targets: names
    });
  }

  const extras = [easing, delayMs === 0 ? null : `${delayMs}ms`].filter(word => word !== null);
  const hasExtras = extras.length > 0;
  if (hasExtras) {
    reader.warn(`transition: "${extras.join(" ")}" ignored on ${name} (WinUI's implicit transitions take a duration only)`);
  }

  return targets.map(([target, type]) => ({
    kind: OUTPUT_WRITE,
    target,
    value: `<${type} Duration="${duration(durationMs)}"/>`
  } as const satisfies Output));
}

// One entry of the list as its writes.
function entryOutputs(parts: EntryInput) {
  const { name, durationMs, delayMs } = parts.entry;
  const isAtOnce = durationMs + delayMs <= 0;
  if (isAtOnce) {
    return [];
  }

  const isDiscrete = DISCRETE_MEMBERS.includes(name);
  return storyboardOutputs(parts) ?? (isDiscrete ? discreteOutputs(parts) : implicitOutputs(parts));
}

// `all` as an entry for each property that takes part: the ones WinUI animates
// implicitly, and of the others those the rules give a value that can be animated.
function withEveryProperty({ input, entry }: Omit<EntryInput, "reader">) {
  const isEvery = entry.name === ALL;
  if (!isEvery) {
    return [entry];
  }

  const { computed } = input;
  const storyboards = [...STORYBOARD_PROPERTIES.keys()].filter(member => member !== EASED_OPACITY && (isKeywordSizing(input) && GLIDE_AXES.has(member) || isAnimatable({
    input,
    member
  })));
  const discrete = entry.isDiscreteAllowed ? DISCRETE_MEMBERS.filter(member => computed.has(member)) : [];
  const background = computed.has(BACKGROUND) ? [BACKGROUND] : [];
  return [...IMPLICIT_MEMBERS, ...background, ...storyboards, ...discrete].map(name => ({
    ...entry,
    name
  }));
}

// The property an output eases: WinUI's implicit transition of it and the module that eases it are one.
function easedBy(target: string) {
  return EASED_PROPERTIES.find(({ write }) => write === target)?.target ?? target;
}

// One transition per WinUI property: a later entry (`all, opacity 1s`) wins.
function lastPerTarget(outputs: Output[]) {
  return outputs.filter((output, iOutput) => {
    const isOverridden = output.kind === OUTPUT_WRITE && outputs
      .slice(iOutput + 1)
      .some(later => later.kind === OUTPUT_WRITE && easedBy(later.target) === easedBy(output.target));
    return !isOverridden;
  });
}

/**
 * An implicit transition is written to each element, not set by its Style: a
 * Setter's value is one object that every element of the Style shares, and
 * WinUI crashes when that shared transition animates (a ListView row restyled
 * before it loads).
 */
function setImplicitTransition(property: string) {
  return (context: WriteContext) => context.native.setTransition({
    control: context.control,
    property,
    xaml: context.value
  });
}

const implicitHandlers = Object.fromEntries(
  [...new Set([...TRANSITION_TARGETS.values()].flat().map(([target]) => target))].map(target => [
    target,
    setImplicitTransition(target)
  ])
);

const VISUAL_TRANSITIONS: ReadonlySet<string> = new Set(["OpacityTransition", "TranslationTransition", "ScaleTransition", "RotationTransition"]);

/** `transition` and its longhands: WinUI's implicit transition for each animatable property named, and Storyboards for the rest. */
function transition(input: GroupInput) {
  // `interpolate-size` alone, with no transition to opt in, writes nothing
  const reader = TRANSITION_MEMBERS.map(member => input.readers.get(member)).find(candidate => candidate !== undefined);
  const isTransitionMissing = reader === undefined;
  if (isTransitionMissing) {
    return [];
  }

  // WinUI refuses its transitions on an element whose visual is in use: a module eases what is placed, and an opacity runs as a Storyboard
  const isPlacedByVisual = isOnVisual(input) || input.computed.values().some(isDrawnOnVisual);
  return lastPerTarget(
    transitionEntries(input).map(entry => isPlacedByVisual ? {
      ...entry,
      easing: entry.easing ?? DEFAULT_EASING
    } : entry).flatMap(entry => withEveryProperty({
      input,
      entry
    })).filter(entry => !isPlacedByVisual || !isImplicitOpacity({
      input,
      entry
    })).flatMap(entry => entryOutputs({
      input,
      reader,
      entry
    }))
  ).filter(output => !isPlacedByVisual || output.kind !== OUTPUT_WRITE || !VISUAL_TRANSITIONS.has(easedBy(output.target)));
}

const storyboardHandlers = Object.fromEntries(
  [...STORYBOARD_PROPERTIES.keys()].map(member => [
    targetOf(member),
    (context: WriteContext) => animateStoryboard({
      context,
      member
    })
  ])
);

const glideHandlers = Object.fromEntries(
  [...GLIDE_AXES.keys()].map(member => [
    glideTargetOf(member),
    (context: WriteContext) => animateGlide({
      context,
      member
    })
  ])
);

const discreteHandlers = Object.fromEntries(
  DISCRETE_WINUI_PROPERTIES.map(property => [
    discreteTargetOf(property),
    (context: WriteContext) => animateDiscrete({
      context,
      property
    })
  ])
);

/** The group of `transition` and its longhands: WinUI's implicit transitions, and the Storyboards of the rest. */
export function transitionProperty() {
  return {
    // `interpolate-size: allow-keywords` lets a size transition run to and from `auto`
    members: [...TRANSITION_MEMBERS, INTERPOLATE_SIZE],
    lower: transition,
    shorthands: new Map([[TRANSITION, expandTransition]]),
    writes: {
      ...implicitHandlers,
      ...storyboardHandlers,
      ...glideHandlers,
      ...discreteHandlers
    }
  } satisfies PropertyGroup;
}
