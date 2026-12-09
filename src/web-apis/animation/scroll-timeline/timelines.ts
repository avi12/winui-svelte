import { parseAxis, parseViewInset, ScrollAxis, type ViewInset } from "#src/css/parse/conditions/scroll-timeline.js";
import { rangeOffsets } from "#src/css/translate/scroll/scroll-link.js";
import { nativeControl } from "#src/renderer/host/control.js";
import { isFrameworkElement } from "#src/win2d/element/element-guard.js";
import { nearestScrollViewer } from "#src/win2d/hosts/scroll-host.js";
import { scrollGeometry, scrollOffset } from "#src/win2d/hosts/scroll-link.js";
import type { ScrollViewer } from "#winui/microsoft/ui/xaml/controls/ScrollViewer";
import type { FrameworkElement } from "#winui/microsoft/ui/xaml/FrameworkElement";

// `ScrollTimeline` and `ViewTimeline` of the web, over Composition: a timeline
// reads a WinUI scroll viewer, and `element.animate(keyframes, { timeline })`
// links the element's opacity, translation, scale and rotation to it, the way
// `animation-timeline` does in CSS (src/win2d/hosts/scroll-link.ts).

const PERCENT = 100;

const FULL = 1;

const NO_INSET: ViewInset = {
  start: {
    isAuto: true,
    offset: {
      pixels: 0,
      fraction: 0
    }
  },
  end: {
    isAuto: true,
    offset: {
      pixels: 0,
      fraction: 0
    }
  }
};

const AUTO = "auto";

/** A progress as the web's `CSSUnitValue` gives it: a number with its unit, here always `percent`. */
export interface TimelineProgress {
  readonly value: number;
  readonly unit: "percent";
}

/** The options of `new ScrollTimeline()`. */
export interface ScrollTimelineOptions {
  /** The element that scrolls: a `<scroll-viewer>`; without one the timeline is inactive. */
  readonly source?: object | null;
  /** `block` or `y` (vertical, the default), `inline` or `x` (horizontal). */
  readonly axis?: string;
}

/** The options of `new ViewTimeline()`. */
export interface ViewTimelineOptions {
  /** The element whose passage through its scroll viewer the timeline measures. */
  readonly subject: object;
  readonly axis?: string;
  /** Where the scrollport starts and ends, `auto` or lengths in px or percentages: `"10px"`, `["10px", "20%"]`. */
  readonly inset?: string | readonly string[];
}

function invalidAxis(axis: string) {
  return new TypeError(`axis must be block, inline, x or y, found "${axis}"`);
}

function axisOf(word: string | undefined) {
  const isDefault = word === undefined;
  if (isDefault) {
    return ScrollAxis.VERTICAL;
  }

  const axis = parseAxis(word);
  const isInvalid = axis === null;
  if (isInvalid) {
    throw invalidAxis(word);
  }

  return axis;
}

function isScrollViewer(value: unknown): value is ScrollViewer {
  const isObject = typeof value === "object" && value !== null;
  return isObject && "changeView" in value && "scrollableHeight" in value;
}

/** The WinUI side of a timeline: its scroll viewer and axis, and for a view timeline the subject and inset. */
export interface ScrollTimelineLink {
  readonly scroller: ScrollViewer;
  readonly axis: ScrollAxis;
  readonly subject: FrameworkElement | null;
  readonly inset: ViewInset;
}

function linkOf(link: ScrollTimelineLink) {
  return link;
}

function percentOf(fraction: number) {
  const clamped = Math.min(Math.max(fraction, 0), FULL);
  return {
    value: clamped * PERCENT,
    unit: "percent"
  } satisfies TimelineProgress;
}

/**
 * A timeline whose time is how far a scroll viewer is scrolled: `currentTime`
 * is a percentage of its scrollable range (null while the source is no scroll
 * viewer or is not in a window yet).
 */
export class ScrollTimeline {
  readonly axis: string;
  protected readonly scrollAxis: ScrollAxis;
  private readonly ownSource: object | null;

  constructor(options: ScrollTimelineOptions = {}) {
    this.scrollAxis = axisOf(options.axis);
    this.axis = options.axis ?? "block";
    this.ownSource = options.source ?? null;
  }

  /** The element that scrolls. */
  get source() {
    return this.ownSource;
  }

  /** How far the source is scrolled, as a percentage of its range. */
  get currentTime() {
    const control = this.sourceControl();
    if (!isScrollViewer(control)) {
      return null;
    }

    const { scrollExtent } = scrollGeometry({
      scroller: control,
      link: {
        axis: this.scrollAxis,
        inset: NO_INSET,
        subject: null
      }
    });
    const offset = scrollOffset({
      scroller: control,
      axis: this.scrollAxis
    });
    return percentOf(scrollExtent > 0 ? offset / scrollExtent : 0);
  }

  /** The timeline's duration: always 100 percent. */
  get duration() {
    return percentOf(FULL);
  }

  /** The native scroll viewer the timeline reads, or null. */
  protected sourceControl() {
    return this.ownSource === null ? null : nativeControl(this.ownSource);
  }

  /** The WinUI side of the timeline, for `animate()`: the scroll viewer, the axis, the subject and the inset. */
  nativeLink() {
    const control = this.sourceControl();
    return isScrollViewer(control) ? linkOf({
      scroller: control,
      axis: this.scrollAxis,
      subject: null,
      inset: NO_INSET
    }) : null;
  }
}

/**
 * A timeline whose time is how far its subject has crossed the scroll viewer
 * it is in, from entering the viewport (0 percent) to leaving it (100 percent).
 */
export class ViewTimeline extends ScrollTimeline {
  private readonly subjectNode: object;
  private readonly viewInset: ViewInset;

  constructor(options: ViewTimelineOptions) {
    super(options.axis === undefined ? {} : { axis: options.axis });
    this.subjectNode = options.subject;
    const insetText = [options.inset ?? []].flat().join(" ");
    const parsed = parseViewInset(insetText === "" ? AUTO : insetText);
    if (!parsed.isValid) {
      throw new TypeError(`inset: ${parsed.reason}`);
    }

    this.viewInset = parsed.value;
  }

  /** The element that crosses the viewport. */
  get subject() {
    return this.subjectNode;
  }

  override get currentTime() {
    const link = this.nativeLink();
    const isUnlinked = link === null;
    if (isUnlinked) {
      return null;
    }

    const range = rangeOffsets({
      geometry: scrollGeometry({
        scroller: link.scroller,
        link
      }),
      start: null,
      end: null
    });
    const offset = scrollOffset({
      scroller: link.scroller,
      axis: link.axis
    });
    return percentOf((offset - range.start) / (range.end - range.start));
  }

  override nativeLink() {
    const subject = nativeControl(this.subjectNode);
    const scroller = isFrameworkElement(subject) ? nearestScrollViewer(subject) : null;
    const isLinked = scroller !== null && isFrameworkElement(subject);
    return isLinked ? linkOf({
      scroller,
      axis: this.scrollAxis,
      subject,
      inset: this.viewInset
    }) : null;
  }
}
