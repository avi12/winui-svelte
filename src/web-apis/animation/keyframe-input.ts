import { readComposite } from "#src/renderer/host/values/composite.js";
import type { Keyframe } from "#src/renderer/host/animation/keyframes.js";

// The keyframes of `animate()` as the web writes them: a list of keyframes, or
// an object of property value lists. The Web Animations API and the scroll
// timelines read them alike.

const KEYFRAME_OFFSET = "offset";
const KEYFRAME_COMPOSITE = "composite";

type PropertyValues = readonly (string | number | null)[] | string | number | null;

/** The keyframes of `animate()`: a list of them, or properties with the list of their values. */
export type KeyframeInput = readonly Keyframe[] | Record<string, PropertyValues>;

function isKeyframeList(input: KeyframeInput): input is readonly Keyframe[] {
  return Array.isArray(input);
}

// A list of composite operations repeats over the keyframes; a property list holds its last value.
function fromProperties(input: Record<string, PropertyValues>) {
  const lists = Object.entries(input)
    .filter(([name]) => name !== KEYFRAME_OFFSET)
    .map(([name, values]) => [name, [values].flat()] as const);
  const count = Math.max(0, ...lists.filter(([name]) => name !== KEYFRAME_COMPOSITE).map(([, values]) => values.length));
  return Array.from({ length: count }, (_, i) => Object.fromEntries(
    lists.flatMap(([name, values]) => {
      const isCycled = name === KEYFRAME_COMPOSITE;
      const value = values[isCycled ? i % values.length : Math.min(i, values.length - 1)];
      return value === undefined ? [] : [[name, value]];
    })
  ));
}

/**
 * The keyframes of `animate()` as a list of keyframes, whichever form they were written in.
 *
 * @param input - A list of keyframes, an object of property value lists, or null.
 * @returns One object for each keyframe.
 * @throws {TypeError} For a `composite` that is not one.
 */
export function normalizeKeyframes(input: KeyframeInput | null) {
  const isEmpty = input === null;
  if (isEmpty) {
    return [];
  }

  const keyframes: Keyframe[] = isKeyframeList(input) ? input.map(keyframe => ({ ...keyframe })) : fromProperties(input);
  for (const keyframe of keyframes) {
    // Throws for what is not an operation, as the web does.
    readComposite(keyframe[KEYFRAME_COMPOSITE]);
  }

  return keyframes;
}
