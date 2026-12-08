import type { KeyframeInput } from "./keyframe-input.ts";
import { isMotionReducedFor } from "#src/renderer/host/animation/motion-preference.js";
import { read } from "#src/renderer/host/values/reflect.js";
import { ElementNode } from "#src/renderer/tree/dom.js";
import {
  animateOnTimeline,
  ScrollLinkedAnimation,
  type ScrollTimingOptions
} from "#src/web-apis/animation/scroll-timeline/linked-animation.js";
import { ScrollTimeline, ViewTimeline } from "#src/web-apis/animation/scroll-timeline/timelines.js";
import { defineProperty } from "#src/web-apis/install.js";

export type {
  ScrollTimelineLink,
  ScrollTimelineOptions,
  TimelineProgress,
  ViewTimelineOptions,
} from "#src/web-apis/animation/scroll-timeline/timelines.js";
export { ScrollTimeline, ViewTimeline } from "#src/web-apis/animation/scroll-timeline/timelines.js";
export type { ScrollTimingOptions } from "#src/web-apis/animation/scroll-timeline/linked-animation.js";
export { ScrollLinkedAnimation } from "#src/web-apis/animation/scroll-timeline/linked-animation.js";

/** What `installScrollTimeline` takes. */
export interface ScrollTimelineInstallOptions {
  /** Whether the user asked for reduced motion, which stops an animation from starting; default: Windows' setting. */
  readonly isMotionReduced?: () => boolean;
}

function isTimelineOptions(value: unknown): value is ScrollTimingOptions {
  return typeof value === "object" && value !== null;
}

function defineAnimate({ previous, isMotionReduced }: {
  previous: (this: object, keyframes: KeyframeInput, options?: unknown) => unknown;
  isMotionReduced: ScrollTimelineInstallOptions["isMotionReduced"];
}) {
  return function animate(this: object, keyframes: KeyframeInput, options?: unknown) {
    const timeline = isTimelineOptions(options) ? options.timeline : null;
    const isLinked = timeline instanceof ScrollTimeline && isTimelineOptions(options);
    if (!isLinked) {
      return previous.call(this, keyframes, options);
    }

    const isSkipped = isMotionReducedFor({
      node: this,
      ...isMotionReduced === undefined ? {} : { isMotionReduced }
    });
    if (isSkipped) {
      return new ScrollLinkedAnimation({
        timeline,
        target: this,
        unlink: null
      });
    }

    return animateOnTimeline({
      node: this,
      keyframes,
      options,
      timeline
    });
  };
}

type AnimateMethod = (this: object, keyframes: KeyframeInput, options?: unknown) => unknown;

function isAnimateMethod(value: unknown): value is AnimateMethod {
  return typeof value === "function";
}

/**
 * Gives the tree's elements scroll timelines: `ScrollTimeline` and
 * `ViewTimeline` are defined on the global scope, and
 * `element.animate(keyframes, { timeline })` links the element to the timeline
 * instead of to the clock. The element's opacity, translation, scale and
 * rotation follow the scroll viewer on the compositor (the same Composition
 * expressions as CSS's `animation-timeline`), with the keyframes spaced by
 * their `offset` and `rangeStart` and `rangeEnd` choosing the part of the
 * timeline they span. Width, height, colors and the rest are refused with a
 * `NotSupportedError`; so are an easing other than `linear` and more than one
 * iteration. The animation `animate()` returns has `timeline`, `playState`
 * and `cancel()`. Under reduced motion the animation does not start. A call
 * without a timeline goes on to whatever `animate` was before (install
 * `installAnimations` first for the Web Animations API). Install this only
 * when the app uses a scroll timeline: it is not part of `installWebApis`.
 *
 * @param options - Where the reduced-motion setting comes from, for a test.
 * @returns A function that puts the elements back as they were.
 */
export function installScrollTimeline(options: ScrollTimelineInstallOptions = {}) {
  const previous = read(ElementNode.prototype, "animate");
  if (!isAnimateMethod(previous)) {
    throw new Error("install the element animation engine first: call installAnimations() or enableElementAnimation()");
  }

  const restores = [
    defineProperty({
      name: "animate",
      target: ElementNode.prototype,
      value: defineAnimate({
        previous,
        isMotionReduced: options.isMotionReduced
      })
    }),
    defineProperty({
      name: "ScrollTimeline",
      value: ScrollTimeline
    }),
    defineProperty({
      name: "ViewTimeline",
      value: ViewTimeline
    })
  ];
  return () => {
    for (const restore of restores.reverse()) {
      restore();
    }
  };
}
