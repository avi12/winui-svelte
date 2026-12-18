import type { ElementAnimationOptions } from "#src/renderer/host/animation/engine/motion-types.js";
import { createEngine } from "#src/renderer/host/animation/engine/create-engine.js";
import { dispatcherClock } from "./frame-clock.ts";
import { flush } from "#src/runtime/scheduling.js";
import { doubleCollection } from "#src/renderer/host/values/values.js";
import { isMotionReducedBySystem } from "#src/window/media/reduced-motion.js";
import { read } from "#src/renderer/host/values/reflect.js";
import { CANCEL_FRAME, define, elementMembers, GET_COMPUTED_STYLE, REQUEST_FRAME } from "#src/renderer/host/animation/engine/element-members.js";
import type { NativeValue } from "#src/winrt/native-value.js";
import { isCallable, isMotionNode } from "#src/renderer/host/animation/engine/motion-types.js";
import { ElementNode } from "#src/renderer/tree/dom.js";

export { type AnimateOptions, type BlurSetter, type ElementAnimationHandle, type ElementAnimationOptions, PlayState, provideElementBlur } from "#src/renderer/host/animation/engine/motion-types.js";

let disableCurrent: (() => void) | null = null;

/**
 * Turns on what Svelte's transitions need of a WinUI element: `animate()`,
 * `getAnimations()`, `getBoundingClientRect()`, `getTotalLength()` (for
 * `draw`) and `inert` on the tree's elements, and on the global scope
 * `getComputedStyle` (which answers for WinUI's elements and passes any other
 * to the one there was, if any), `requestAnimationFrame` and
 * `cancelAnimationFrame` (for `tweened`, `spring` and a transition's `tick`).
 * An animation of only opacity, translate, scale and rotate, played from its
 * start once with no delay (two keyframes on any curve, or more on a linear
 * one, as Svelte's transitions make), runs on the composition thread, frame by
 * frame however busy the UI thread is; the rest, and a `tick`, step on the clock.
 * The Vite plugin calls it from every component that uses a `transition:`,
 * `in:`, `out:` or `animate:` directive or imports `svelte/transition`,
 * `svelte/animate` or `svelte/motion`; call it yourself only to give another
 * clock (a test) or when you do not use the plugin. Calling it again with no
 * options keeps what is on. An app that never imports this module does not
 * bundle any of it.
 *
 * @param options - The clock, to step by something other than the UI thread's timer, and what to do after a frame.
 * @returns A function that turns it off again.
 */
export function enableElementAnimation(options?: ElementAnimationOptions) {
  const current = disableCurrent;
  const isAlreadyOn = options === undefined && current !== null;
  if (isAlreadyOn) {
    return current;
  }

  current?.();
  const engine = createEngine({
    clock: options?.clock ?? dispatcherClock,
    onFrame: options?.onFrame ?? flush,
    warn: options?.warn ?? (message => console.warn(message)),
    createDashes: options?.createDashes ?? doubleCollection,
    isMotionReduced: options?.isMotionReduced ?? isMotionReducedBySystem,
    setBlur: options?.setBlur
  });

  const previousComputedStyle = read(globalThis, GET_COMPUTED_STYLE);
  function computedStyleOf(node: NativeValue, ...rest: NativeValue[]) {
    if (isMotionNode(node)) {
      return engine.computedStyle(node);
    }

    if (!isCallable(previousComputedStyle)) {
      throw new TypeError("getComputedStyle was given something that is not a WinUI element ");
    }

    return previousComputedStyle.call(globalThis, node, ...rest);
  }

  const { prototype } = ElementNode;
  const members = elementMembers({
    engine,
    original: {
      style: Object.getOwnPropertyDescriptor(prototype, "style")?.get,
      addEventListener: prototype.addEventListener,
      removeEventListener: prototype.removeEventListener
    }
  });
  const undo = [
    ...Object.entries(members).map(([name, descriptor]) => define({
      target: ElementNode.prototype,
      name,
      descriptor
    })),
    define({
      target: globalThis,
      name: GET_COMPUTED_STYLE,
      descriptor: {
        value: computedStyleOf
      }
    }),
    define({
      target: globalThis,
      name: REQUEST_FRAME,
      descriptor: {
        value: engine.requestFrame
      }
    }),
    define({
      target: globalThis,
      name: CANCEL_FRAME,
      descriptor: {
        value: engine.cancelFrame
      }
    })
  ];

  function disable() {
    for (const restore of undo) {
      restore();
    }

    disableCurrent = null;
  }

  disableCurrent = disable;
  return disable;
}
