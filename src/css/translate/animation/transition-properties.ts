import { type GroupInput, type Output, OUTPUT_WRITE, type PropertyGroup, type WriteContext } from "#src/css/translate/engine/property-kit.js";
import type { Reader } from "#src/css/parse/syntax/reader.js";
import { parseMilliseconds, splitCommas, splitWords } from "#src/css/parse/math/values.js";
import { parseEasing } from "#src/css/translate/animation/easing.js";
import { animateStoryboard, duration, EASED_OPACITY, parseOpacity, STORYBOARD_PROPERTIES, storyboardWrite, targetOf } from "#src/css/translate/animation/transition/storyboard-transition.js";
import { DISCRETE_MEMBERS, DISCRETE_WINUI_PROPERTIES } from "./discrete-properties.ts";
import { animateGlide, GLIDE_AXES, GLIDE_REMEDY, glideTargetOf, glideWrite, INTERPOLATE_SIZE, isKeywordSizing } from "#src/css/translate/animation/transition/size-glide.js";
import { ALLOW_DISCRETE, animateDiscrete, discreteTargetOf, discreteWrite } from "#src/css/translate/animation/transition/discrete-transition.js";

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
  ]],
  ["all", [
    ["OpacityTransition", "ScalarTransition"],
    ["TranslationTransition", "Vector3Transition"],
    ["ScaleTransition", "Vector3Transition"],
    ["RotationTransition", "ScalarTransition"]
  ]]
]);

// An opacity with a timing function, between opacities the rules write, runs
// as a Storyboard; otherwise as WinUI's implicit transition, which takes a duration only
function isImplicitOpacity({ input, name, rest }: {
  input: GroupInput;
  name: string;
  rest: readonly string[];
}) {
  const isEased = rest.some(word => parseEasing(word) !== null);
  const hasWrittenOpacity = parseOpacity(input.computed.get(EASED_OPACITY)?.value.trim() ?? "") !== null;
  return name === EASED_OPACITY && !(isEased && hasWrittenOpacity);
}

// The writes of a size that glides to and from auto, or of a Storyboard; null when the property is neither
function storyboardOutputs({ input, name, durationMs, rest }: {
  input: GroupInput;
  name: string;
  durationMs: number;
  rest: readonly string[];
}) {
  const isGlide = GLIDE_AXES.has(name) && isKeywordSizing(input);
  if (isGlide) {
    return glideWrite({
      input,
      member: name,
      durationMs,
      rest
    });
  }

  const isStoryboard = STORYBOARD_PROPERTIES.has(name) && !isImplicitOpacity({
    input,
    name,
    rest
  });
  return isStoryboard ? storyboardWrite({
    input,
    member: name,
    durationMs,
    rest,
    ...GLIDE_AXES.has(name) && {
      remedy: GLIDE_REMEDY
    }
  }) : null;
}

// One entry of a `transition` list (`property duration ...`) as its writes.
function entryOutputs({ input, reader, entry }: {
  input: GroupInput;
  reader: Reader;
  entry: string;
}) {
  const outputs: Output[] = [];
  const [property = "", time, ...rest] = splitWords(entry);
  const name = property.toLowerCase();
  const milliseconds = time === undefined ? null : parseMilliseconds(time);
  const animated = milliseconds === null ? null : storyboardOutputs({
    input,
    name,
    durationMs: milliseconds,
    rest
  });
  if (animated !== null) {
    return animated;
  }

  const isDiscrete = DISCRETE_MEMBERS.includes(name) && milliseconds !== null;
  if (isDiscrete) {
    const isAllowed = rest.includes(ALLOW_DISCRETE);
    if (isAllowed) {
      outputs.push(
        ...discreteWrite({
          input,
          member: name,
          durationMs: milliseconds,
          rest
        })
      );
    } else {
      reader.warn(`transition: ${property} steps instead of blending: add allow-discrete to hold the old value for the duration; ignored`);
    }

    return outputs;
  }

  const targets = TRANSITION_TARGETS.get(name);
  const isTargetsMissing = targets === undefined;
  if (isTargetsMissing) {
    reader.warn(`transition: ${property} cannot be animated (WinUI animates opacity, translate, scale, rotate, background, color, border-color, width, height, font-size, a shadow's depth, and display or any keyword property with allow-discrete); ignored`);
    return outputs;
  }

  const isMillisecondsMissing = milliseconds === null;
  if (isMillisecondsMissing) {
    reader.expectedToken({
      what: "`property duration`",
      token: entry
    });
    return outputs;
  }

  const hasRestItems = rest.length > 0;
  if (hasRestItems) {
    reader.warn(`transition: "${rest.join(" ")}" ignored (WinUI's implicit transitions take a duration only)`);
  }

  for (const [target, type] of targets) {
    outputs.push({
      kind: OUTPUT_WRITE,
      target,
      value: `<${type} Duration="${duration(milliseconds)}"/>`
    });
  }

  return outputs;
}

// One transition per WinUI property: a later entry (`all, opacity 1s`) wins.
function lastPerTarget(outputs: Output[]) {
  return outputs.filter((output, iOutput) => {
    const isOverridden = output.kind === OUTPUT_WRITE && outputs
      .slice(iOutput + 1)
      .some(later => later.kind === OUTPUT_WRITE && later.target === output.target);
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

/** `transition`: WinUI's implicit transition for each animatable property named, and a border color's Storyboard. */
function transition(input: GroupInput) {
  // `interpolate-size` alone, with no transition to opt in, writes nothing
  const isTransitionMissing = !input.computed.has("transition");
  if (isTransitionMissing) {
    return [];
  }

  const reader = input.reading("transition");
  return lastPerTarget(
    splitCommas(reader.declaration.value)
      .filter(entry => (splitWords(entry)[0] ?? "").toLowerCase() !== "none")
      .flatMap(entry => entryOutputs({
        input,
        reader,
        entry
      }))
  );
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

/** The group of `transition`: WinUI's implicit transitions, and the Storyboards of the rest. */
export function transitionProperty() {
  return {
    // `interpolate-size: allow-keywords` lets a size transition run to and from `auto`
    members: ["transition", INTERPOLATE_SIZE],
    lower: transition,
    writes: {
      ...implicitHandlers,
      ...storyboardHandlers,
      ...glideHandlers,
      ...discreteHandlers
    }
  } satisfies PropertyGroup;
}
