import type { AnimateOptions, ElementAnimationHandle } from "#src/renderer/host/animation/element-animation.js";
import type { Keyframe } from "#src/renderer/host/animation/keyframes.js";
import type { createAnimationList } from "#src/web-apis/animation/animation-list.js";
import type { Animation } from "#src/web-apis/animation/animations/animation.js";
import { DomErrorName, domException } from "#src/web-apis/events/dom-exception.js";

type NativeAnimate = (this: object, keyframes: Keyframe[], options: AnimateOptions) => ElementAnimationHandle;

/**
 * The state of the installed animations.
 *
 */
export interface AnimationsContext {
  readonly nativeAnimate: NativeAnimate;
  readonly animations: ReturnType<typeof createAnimationList<Animation>>;
  readonly now: () => number;
}

export let context: AnimationsContext | undefined;

/** Replaces this module's `context`. */
export function setContext(value: AnimationsContext | undefined) {
  context = value;
}

/**
 * The installed state; throws before the install.
 *
 */
export function requireContext() {
  if (!context) {
    throw domException({
      name: DomErrorName.INVALID_STATE,
      message: "Animations are not installed: call installAnimations() first"
    });
  }

  return context;
}

/**
 * Whether a value is the animate method an element already has.
 *
 */
export function isNativeAnimate(value: unknown): value is NativeAnimate {
  return typeof value === "function";
}
