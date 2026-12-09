import { createAnimationList, isInDocument } from "./animation-list.ts";
import type { KeyframeInput } from "./keyframe-input.ts";
import {
  type ElementAnimationOptions,
  enableElementAnimation
} from "#src/renderer/host/animation/element-animation.js";
import {
  type ConnectedAnimationHost,
  connectElement,
  startConnected
} from "#src/renderer/host/transition/connected-animation.js";
import { isRecord, read } from "#src/renderer/host/values/reflect.js";
import { ElementNode } from "#src/renderer/tree/dom.js";
import { Animation, AnimationPlaybackEvent } from "#src/web-apis/animation/animations/animation.js";
import { type AnimationsContext, isNativeAnimate, setContext } from "#src/web-apis/animation/animations/context.js";
import { KeyframeEffect, type KeyframeEffectOptions } from "#src/web-apis/animation/animations/keyframe-effect.js";
import { DomErrorName, domException } from "#src/web-apis/events/dom-exception.js";
import { defineDocumentProperty, defineProperty } from "#src/web-apis/install.js";
import type { UIElement } from "#src/winui.js";

export type { KeyframeInput } from "#src/web-apis/animation/keyframe-input.js";
export { CompositeOperation, IterationCompositeOperation } from "#src/renderer/host/values/composite.js";
export type {
  ComputedEffectTiming,
  KeyframeEffectOptions,
} from "#src/web-apis/animation/animations/keyframe-effect.js";
export { KeyframeEffect } from "#src/web-apis/animation/animations/keyframe-effect.js";
export type { AnimationPlayState } from "#src/web-apis/animation/animations/animation.js";
export { Animation, AnimationPlaybackEvent } from "#src/web-apis/animation/animations/animation.js";

/** What `installAnimations` takes: the engine's options, and a stand-in for WinUI's connected animations. */
export interface AnimationsInstallOptions extends ElementAnimationOptions {
  /** The service the connected-animation extras use; default: the current view's. */
  readonly connectedAnimations?: ConnectedAnimationHost;
}

declare global {
  // The connected-animation extras join the standard element wherever this module is imported.
  interface Element {
    /**
     * WinUI only: remembers the element as the start of a connected
     * animation, to be finished by `startConnectedAnimation` with the same key
     * on the next page. Call it just before navigating away.
     */
    prepareConnectedAnimation?(key: string): void;

    /**
     * WinUI only: plays the connected animation `prepareConnectedAnimation`
     * set up under the key, from where that element was to this one.
     *
     * @returns True when it started, false when none was prepared under the key.
     */
    startConnectedAnimation?(key: string): boolean;
  }
}

// The tag fixes the control's class; the engine cannot check that from here.
function isElementControl(_value: object): _value is UIElement {
  return true;
}

function controlOf(node: object) {
  const control = read(read(node, "native"), "control");
  const isControl = isRecord(control) && isElementControl(control);
  if (!isControl) {
    throw domException({
      name: DomErrorName.INVALID_STATE,
      message: "The element has no WinUI control yet"
    });
  }

  return control;
}

/**
 * Gives the tree's elements the Web Animations API: `element.animate()` returns
 * an `Animation` with `play`, `pause`, `finish`, `cancel`, `reverse`,
 * `currentTime`, `playbackRate`, `finished` and the `finish` and `cancel`
 * events, `element.getAnimations()` and `document.getAnimations()` list the
 * ones still playing or showing a `fill`, and `Animation` and
 * `KeyframeEffect` are defined on the global scope. They are the element
 * animation engine's (`enableElementAnimation`, which this turns on): the
 * control's opacity, translation, scale, rotation, size, margin and the rest
 * that engine animates, with the keyframes spaced evenly (an `offset` or a
 * per-keyframe `easing` is ignored) and the timing's `delay`, `endDelay`,
 * `iterations`, `direction`, `easing` and `fill` honoured. What WinUI cannot
 * animate is ignored with one warning. Beyond the web: `prepareConnectedAnimation(key)`
 * and `startConnectedAnimation(key)` on elements, over WinUI's connected
 * animations. `composite` joins the keyframes with what is underneath, and
 * `iterationComposite` builds each iteration on the last. Not
 * covered: pseudo-elements and scroll timelines.
 *
 * @param options - The engine's options (its clock, for a test), and a stand-in for the connected animation service.
 * @returns A function that puts the elements back as they were; the engine stays on unless options were given.
 */
export function installAnimations(options?: AnimationsInstallOptions) {
  const { connectedAnimations, ...engineOptions } = options ?? {};
  const hasEngineOptions = Object.keys(engineOptions).length > 0;
  const disableEngine = enableElementAnimation(hasEngineOptions ? engineOptions : undefined);
  const nativeAnimate = read(ElementNode.prototype, "animate");
  if (!isNativeAnimate(nativeAnimate)) {
    throw new Error("the element animation engine did not define animate()");
  }

  const installed: AnimationsContext = {
    nativeAnimate,
    animations: createAnimationList<Animation>(),
    now: () => options?.clock?.now() ?? performance.now()
  };
  setContext(installed);
  const connectedHost = connectedAnimations === undefined ? {} : { host: connectedAnimations };
  const restores = [
    defineProperty({
      name: "animate",
      target: ElementNode.prototype,
      value(this: object, keyframes: KeyframeInput, timing?: number | KeyframeEffectOptions) {
        const animation = new Animation(new KeyframeEffect(this, keyframes, timing));
        animation.id = typeof timing === "object" ? timing.id ?? "" : "";
        animation.play();
        return animation;
      }
    }),
    defineProperty({
      name: "getAnimations",
      target: ElementNode.prototype,
      value(this: object) {
        return installed.animations.list(target => target === this);
      }
    }),
    defineDocumentProperty({
      name: "getAnimations",
      value: () => installed.animations.list(isInDocument)
    }),
    defineProperty({
      name: "prepareConnectedAnimation",
      target: ElementNode.prototype,
      value(this: object, key: string) {
        connectElement({
          key,
          element: controlOf(this),
          ...connectedHost
        });
      }
    }),
    defineProperty({
      name: "startConnectedAnimation",
      target: ElementNode.prototype,
      value(this: object, key: string) {
        return startConnected({
          key,
          element: controlOf(this),
          ...connectedHost
        });
      }
    }),
    defineProperty({
      name: "Animation",
      value: Animation
    }),
    defineProperty({
      name: "KeyframeEffect",
      value: KeyframeEffect
    }),
    defineProperty({
      name: "AnimationPlaybackEvent",
      value: AnimationPlaybackEvent
    })
  ];
  return () => {
    for (const restore of restores.reverse()) {
      restore();
    }

    installed.animations.cancelAll();

    setContext(undefined);

    if (hasEngineOptions) {
      disableEngine();
    }
  };
}
