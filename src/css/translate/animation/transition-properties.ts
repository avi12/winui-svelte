import { type GroupInput, type Output, OUTPUT_WRITE, type PropertyGroup, type WriteContext } from "#src/css/translate/engine/property-kit.js";
import type { Reader } from "#src/css/parse/syntax/reader.js";
import { parseMilliseconds, splitCommas, splitWords } from "#src/css/parse/math/values.js";
import { animateStoryboard, duration, STORYBOARD_PROPERTIES, storyboardWrite, targetOf } from "#src/css/translate/animation/transition/storyboard-transition.js";
import { DISCRETE_MEMBERS, DISCRETE_WINUI_PROPERTIES } from "./discrete-properties.ts";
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
  const isStoryboard = STORYBOARD_PROPERTIES.has(name) && milliseconds !== null;
  if (isStoryboard) {
    outputs.push(
      ...storyboardWrite({
        input,
        member: name,
        durationMs: milliseconds,
        rest
      })
    );
    return outputs;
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
    members: ["transition"],
    lower: transition,
    writes: {
      ...implicitHandlers,
      ...storyboardHandlers,
      ...discreteHandlers
    }
  } satisfies PropertyGroup;
}
