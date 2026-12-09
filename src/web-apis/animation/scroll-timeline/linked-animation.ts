import { parseRangePoint, Scroller, TimelineKind } from "#src/css/parse/conditions/scroll-timeline.js";
import { tracksOf } from "#src/css/translate/animation/animation-tracks.js";
import { isLinear, parseEasing } from "#src/css/translate/animation/easing.js";
import { linkedTracksOf } from "#src/css/translate/animation/linked-tracks.js";
import type { LinkedAnimation } from "#src/css/translate/scroll/scroll-link.js";
import { nativeControl } from "#src/renderer/host/control.js";
import { type KeyframeInput, normalizeKeyframes } from "#src/web-apis/animation/keyframe-input.js";
import type { ScrollTimeline, ScrollTimelineLink } from "#src/web-apis/animation/scroll-timeline/timelines.js";
import { DomErrorName, domException } from "#src/web-apis/events/dom-exception.js";
import { isFrameworkElement } from "#src/win2d/element/element-guard.js";
import { linkScroll } from "#src/win2d/hosts/scroll-link.js";
import { releaseProjected } from "#winui/lifetime";

const KEYFRAME_FIELDS = new Set(["offset", "easing", "composite"]);

const REVERSE = "reverse";

/** What `element.animate()` adds to the web's timing for a scroll-linked animation. */
export interface ScrollTimingOptions {
  readonly timeline?: ScrollTimeline | null;
  /** Where the animation starts in the timeline: `normal`, a percentage, or a range name and offset (`"entry 10%"`). */
  readonly rangeStart?: string;
  readonly rangeEnd?: string;
  readonly direction?: string;
  readonly easing?: string;
  readonly iterations?: number;
  readonly id?: string;
}

/** What `element.animate()` returns for a scroll-linked animation. */
export class ScrollLinkedAnimation {
  readonly timeline: ScrollTimeline;
  readonly target: object;
  id = "";
  private unlink: (() => void) | null;

  constructor({ timeline, target, unlink }: {
    timeline: ScrollTimeline;
    target: object;
    unlink: (() => void) | null;
  }) {
    this.timeline = timeline;
    this.target = target;
    this.unlink = unlink;
  }

  /** `running` while the element follows the timeline, `idle` once cancelled or if it never started. */
  get playState() {
    return this.unlink === null ? "idle" : "running";
  }

  /** Stops following the timeline and puts the element's own values back. */
  cancel() {
    this.unlink?.();
    this.unlink = null;
  }
}

function notSupported(message: string) {
  return domException({
    name: DomErrorName.NOT_SUPPORTED,
    message
  });
}

function kebab(property: string) {
  return property.replaceAll(/[A-Z]/gu, letter => `-${letter.toLowerCase()}`);
}

// The keyframes in the shape the CSS build reads, so the same rules say what Composition can drive.
function keyframesData(input: KeyframeInput) {
  const frames = normalizeKeyframes(input);
  const last = Math.max(frames.length - 1, 1);
  return {
    name: "animate()",
    steps: frames.map((frame, i) => {
      const offset = typeof frame["offset"] === "number" ? frame["offset"] : i / last;
      const fields = Object.entries(frame);
      const declared = fields.filter(([property, value]) => !KEYFRAME_FIELDS.has(property) && value != null);
      return {
        offset,
        declarations: declared.map(([property, value]) => ({
          property: kebab(property),
          value: String(value),
          isImportant: false,
          at: {
            line: 1,
            column: 1
          }
        }))
      };
    })
  };
}

function rangePoint({ text, isEnd }: {
  text: string | undefined;
  isEnd: boolean;
}) {
  const isMissing = text === undefined;
  if (isMissing) {
    return null;
  }

  const parsed = parseRangePoint({
    text,
    isEnd
  });
  if (!parsed.isValid) {
    throw new TypeError(parsed.reason);
  }

  return parsed.value;
}

function checkTiming(options: ScrollTimingOptions) {
  const easing = options.easing === undefined ? null : parseEasing(options.easing);
  const isEasingLinear = options.easing === undefined || easing !== null && isLinear(easing);
  if (!isEasingLinear) {
    throw notSupported("a scroll-linked animation maps the scroll position straight onto its keyframes; use easing: \"linear\"");
  }

  const isOnce = options.iterations === undefined || options.iterations === 1;
  if (!isOnce) {
    throw notSupported("a scroll-linked animation runs once across its range; iterations must be 1");
  }
}

// The tracks Composition can drive, or a NotSupportedError that says which keyframes it cannot.
function linkedTracksFor(keyframes: KeyframeInput) {
  const problems: string[] = [];
  const tracks = tracksOf({
    keyframes: keyframesData(keyframes),
    report: ({ message }) => problems.push(message)
  });
  const { linked, unsupported } = linkedTracksOf(tracks ?? []);
  const hasProblems = problems.length > 0 || unsupported.length > 0;
  if (hasProblems) {
    throw notSupported(problems.join("; ") || `${unsupported.join(", ")} cannot be driven from a scroll position (opacity, translate, scale and rotate can)`);
  }

  return linked;
}

function linkedAnimationOf({ tracks, options, link }: {
  tracks: LinkedAnimation["tracks"];
  options: ScrollTimingOptions;
  link: ScrollTimelineLink;
}) {
  const isScroll = link.subject === null;
  return {
    timeline: isScroll ? {
      kind: TimelineKind.SCROLL,
      scroller: Scroller.NEAREST,
      axis: link.axis
    } : {
      kind: TimelineKind.VIEW,
      axis: link.axis,
      inset: link.inset
    },
    start: rangePoint({
      text: options.rangeStart,
      isEnd: false
    }),
    end: rangePoint({
      text: options.rangeEnd,
      isEnd: true
    }),
    isReversed: options.direction === REVERSE,
    tracks
  } satisfies LinkedAnimation;
}

/**
 * Animates an element along a scroll or view timeline.
 *
 */
export function animateOnTimeline({ node, keyframes, options, timeline }: {
  node: object;
  keyframes: KeyframeInput;
  options: ScrollTimingOptions;
  timeline: ScrollTimeline;
}) {
  checkTiming(options);
  const tracks = linkedTracksFor(keyframes);
  const target = nativeControl(node);
  const link = timeline.nativeLink();
  const isLinkable = isFrameworkElement(target) && link !== null;
  if (!isLinkable) {
    throw domException({
      name: DomErrorName.INVALID_STATE,
      message: "The element and the timeline's scroll viewer must be in a window"
    });
  }

  const animation = linkedAnimationOf({
    tracks,
    options,
    link
  });
  const unlinkScroll = linkScroll({
    target,
    scroller: link.scroller,
    links: [{
      animation,
      axis: link.axis,
      inset: link.inset,
      subject: link.subject
    }]
  });
  return new ScrollLinkedAnimation({
    timeline,
    target: node,
    unlink() {
      unlinkScroll();
      releaseProjected(link.scroller);
    }
  });
}
