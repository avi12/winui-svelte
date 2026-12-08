import { requireContext } from "./context.ts";
import type { ObserversContext } from "./context.ts";
import { controlOf, emptyBox, intersect, rectangleOf } from "./geometry.ts";
import type { ObservedBox, ObservedControl, ObservedRectangle } from "./geometry.ts";
import { DomErrorName } from "#src/web-apis/events/dom-exception.js";

const MAX_MARGIN_VALUES = 4;
const PERCENT = 100;
const MARGIN_VALUE = /^(-?\d+(?:\.\d+)?)(px|%)$/u;
const DEFAULT_ROOT_MARGIN = "0px";
// The least `delay` of an observer that tracks visibility.
const VISIBILITY_DELAY = 100;

/** The options of `new IntersectionObserver(callback, options)`. */
export interface IntersectionObserverInit {
  readonly root?: object | null;
  readonly rootMargin?: string;
  readonly threshold?: number | readonly number[];
  /** The least time in milliseconds between two measurements of one element; default 0. */
  readonly delay?: number;
  /** Whether entries say `isVisible`; raises `delay` to at least 100. */
  readonly trackVisibility?: boolean;
}

/** What an `IntersectionObserver` reports about one element. */
export class IntersectionObserverEntry {
  readonly time: number;
  readonly target: object;
  readonly rootBounds: ObservedRectangle | null;
  readonly boundingClientRect: ObservedRectangle;
  readonly intersectionRect: ObservedRectangle;
  readonly isIntersecting: boolean;
  readonly intersectionRatio: number;
  /** True only when `trackVisibility` is on and nothing can be covering or distorting the element. */
  readonly isVisible: boolean;

  constructor(init: {
    time: number;
    target: object;
    rootBounds: ObservedBox | null;
    boundingClientRect: ObservedBox;
    intersectionRect: ObservedBox;
    isIntersecting: boolean;
    intersectionRatio: number;
    isVisible: boolean;
  }) {
    this.time = init.time;
    this.target = init.target;
    this.rootBounds = init.rootBounds === null ? null : rectangleOf(init.rootBounds);
    this.boundingClientRect = rectangleOf(init.boundingClientRect);
    this.intersectionRect = rectangleOf(init.intersectionRect);
    this.isIntersecting = init.isIntersecting;
    this.intersectionRatio = init.intersectionRatio;
    this.isVisible = init.isVisible;
  }
}

interface IntersectionObservation {
  readonly target: object;
  readonly control: ObservedControl;
  readonly stops: (() => void)[];
  viewport: ObservedBox | null;
  previousIndex: number;
  previousIsIntersecting: boolean;
  previousIsVisible: boolean;
  measuredAt: number;
  cancelWait: (() => void) | null;
}

// As the web's `long`: a whole number, and nothing under 0 delays.
function delayOf(delay: number | undefined) {
  const whole = Math.trunc(delay ?? 0);
  return Number.isFinite(whole) ? Math.max(whole, 0) : 0;
}

function parseMargin(text: string) {
  const parts = text.trim().split(/\s+/u);
  const values = parts.map(part => MARGIN_VALUE.exec(part));
  const isInvalid = parts.length > MAX_MARGIN_VALUES || values.some(match => match === null);
  if (isInvalid) {
    throw new DOMException(`"${text}" is not a root margin: use up to four lengths in px or %`, DomErrorName.SYNTAX);
  }

  const [top, right = top, bottom = top, left = right] = values.map(match => ({
    amount: Number(match?.[1]),
    isPercent: match?.[2] === "%"
  }));
  return {
    top,
    right,
    bottom,
    left
  };
}

function marginLength({ side, extent }: {
  side: {
    amount: number;
    isPercent: boolean;
  } | undefined;
  extent: number;
}) {
  const isUnset = side === undefined;
  if (isUnset) {
    return 0;
  }

  return side.isPercent ? side.amount * extent / PERCENT : side.amount;
}

function grow({ box, margin }: {
  box: ObservedBox;
  margin: ReturnType<typeof parseMargin>;
}) {
  const top = marginLength({
    side: margin.top,
    extent: box.height
  });
  const right = marginLength({
    side: margin.right,
    extent: box.width
  });
  const bottom = marginLength({
    side: margin.bottom,
    extent: box.height
  });
  const left = marginLength({
    side: margin.left,
    extent: box.width
  });
  return {
    x: box.x - left,
    y: box.y - top,
    width: box.width + left + right,
    height: box.height + top + bottom
  };
}

function thresholdsOf(threshold: number | readonly number[] | undefined) {
  const list = [threshold ?? 0].flat();
  const isInvalid = list.some(value => !(value >= 0 && value <= 1));
  if (isInvalid) {
    throw new RangeError("a threshold is a number from 0 to 1");
  }

  return list.toSorted((first, second) => first - second);
}

function windowBoundsOf(control: ObservedControl) {
  const size = control.xamlRoot?.size;
  return size === undefined ? emptyBox() : {
    x: 0,
    y: 0,
    width: size.width,
    height: size.height
  };
}

function boundsIn({ control, within }: {
  control: ObservedControl;
  within: ObservedControl | null;
}) {
  const box = {
    x: 0,
    y: 0,
    width: control.actualWidth,
    height: control.actualHeight
  };
  return control.transformToVisual?.(within)?.transformBounds(box) ?? box;
}

/** Calls back when an element enters or leaves a viewport: the window, its scrolling ancestors or a `root` element. */
export class IntersectionObserver {
  readonly root: object | null;
  readonly rootMargin: string;
  readonly thresholds: readonly number[];
  readonly delay: number;
  private readonly isTrackingVisibility: boolean;
  private readonly context: ObserversContext;
  private readonly callback: (entries: IntersectionObserverEntry[], observer: IntersectionObserver) => void;
  private readonly observations = new Map<object, IntersectionObservation>();
  private readonly margin: ReturnType<typeof parseMargin>;
  private records: IntersectionObserverEntry[] = [];

  constructor(
    callback: (entries: IntersectionObserverEntry[], observer: IntersectionObserver) => void,
    init: IntersectionObserverInit = {}
  ) {
    this.context = requireContext();
    this.callback = callback;
    this.isTrackingVisibility = init.trackVisibility ?? false;
    const delay = delayOf(init.delay);
    this.delay = this.isTrackingVisibility ? Math.max(delay, VISIBILITY_DELAY) : delay;
    this.root = init.root ?? null;
    this.rootMargin = init.rootMargin ?? DEFAULT_ROOT_MARGIN;
    this.margin = parseMargin(this.rootMargin);
    this.thresholds = thresholdsOf(init.threshold);
  }

  /** Whether entries say `isVisible`. */
  get trackVisibility() {
    return this.isTrackingVisibility;
  }

  /** Starts watching the element; its state is reported once as soon as it is measured. */
  observe(target: object) {
    const control = controlOf(target);
    this.unobserve(target);
    const observation: IntersectionObservation = {
      target,
      control,
      stops: [],
      viewport: null,
      previousIndex: -1,
      previousIsIntersecting: false,
      previousIsVisible: false,
      measuredAt: Number.NEGATIVE_INFINITY,
      cancelWait: null
    };
    const remeasure = () => this.check(observation);
    observation.stops.push(control.onSizeChanged(remeasure));
    const stopViewport = control.onEffectiveViewportChanged?.((_sender, args) => {
      observation.viewport = args.effectiveViewport;
      remeasure();
    });
    const stopRoot = this.rootControl()?.onSizeChanged(remeasure);
    const stopWindow = control.xamlRoot?.onChanged(remeasure);
    // A layout pass can move something over the element; `delay` spaces the measurements.
    const stopLayout = this.isTrackingVisibility ? control.onLayoutUpdated?.(remeasure) : undefined;
    for (const stop of [stopViewport, stopRoot, stopWindow, stopLayout]) {
      const hasStop = stop !== undefined;
      if (hasStop) {
        observation.stops.push(stop);
      }
    }

    this.observations.set(target, observation);
    requireContext().schedule(() => {
      const isStillObserved = this.observations.get(target) === observation;
      if (isStillObserved) {
        remeasure();
      }
    });
  }

  /** Stops watching the element. */
  unobserve(target: object) {
    const observation = this.observations.get(target);
    for (const stop of observation?.stops ?? []) {
      stop();
    }

    observation?.cancelWait?.();
    this.observations.delete(target);
    this.records = this.records.filter(record => record.target !== target);
  }

  /** Stops watching every element. */
  disconnect() {
    for (const target of this.observations.keys()) {
      this.unobserve(target);
    }
  }

  /** Takes the entries not yet delivered. */
  takeRecords() {
    const taken = this.records;
    this.records = [];
    return taken;
  }

  private rootControl() {
    return this.root === null ? null : controlOf(this.root);
  }

  // Whether the `delay` since the last measurement is still running; if so, one
  // measurement is set for its end, so the state the element is left in is reported.
  private isHeldBack(observation: IntersectionObservation) {
    const isUndelayed = this.delay === 0;
    if (isUndelayed) {
      return false;
    }

    const { timer, waits } = this.context;
    const now = timer.now();
    const remaining = observation.measuredAt + this.delay - now;
    const isDue = remaining <= 0;
    if (isDue) {
      observation.cancelWait?.();
      observation.measuredAt = now;
      return false;
    }

    const isWaiting = observation.cancelWait !== null;
    if (isWaiting) {
      return true;
    }

    const stop = timer.after({
      milliseconds: remaining,
      work: () => {
        observation.cancelWait?.();
        this.check(observation);
      }
    });
    function cancelWait() {
      stop();
      waits.delete(cancelWait);
      observation.cancelWait = null;
    }

    observation.cancelWait = cancelWait;
    waits.add(cancelWait);
    return true;
  }

  private check(observation: IntersectionObservation) {
    if (this.isHeldBack(observation)) {
      return;
    }

    const { control } = observation;
    const rootControl = this.rootControl();
    const target = boundsIn({
      control,
      within: null
    });
    const rootBounds = grow({
      box: rootControl === null ? windowBoundsOf(control) : boundsIn({
        control: rootControl,
        within: null
      }),
      margin: this.margin
    });
    const visible = this.visibleOf({
      observation,
      target,
      rootBounds
    });
    const intersection = visible ?? {
      x: target.x,
      y: target.y,
      width: 0,
      height: 0
    };
    const area = target.width * target.height;
    const isIntersecting = visible !== null;
    const isMeasurable = isIntersecting && area > 0;
    const ratio = isMeasurable ? intersection.width * intersection.height / area : Number(isIntersecting);
    const index = isIntersecting ? this.thresholds.filter(value => value <= ratio).length : 0;
    const isVisible = this.isTrackingVisibility && isIntersecting && this.context.isUnobscured({
      control,
      box: intersection
    });
    const isUnchanged = index === observation.previousIndex &&
      isIntersecting === observation.previousIsIntersecting && isVisible === observation.previousIsVisible;
    if (isUnchanged) {
      return;
    }

    observation.previousIndex = index;
    observation.previousIsIntersecting = isIntersecting;
    observation.previousIsVisible = isVisible;
    this.records.push(
      new IntersectionObserverEntry({
        time: this.context.timer.now(),
        target: observation.target,
        rootBounds,
        boundingClientRect: target,
        intersectionRect: intersection,
        isIntersecting,
        intersectionRatio: ratio,
        isVisible
      })
    );
    this.deliver();
  }

  private visibleOf({ observation, target, rootBounds }: {
    observation: IntersectionObservation;
    target: ObservedBox;
    rootBounds: ObservedBox;
  }) {
    const inRoot = intersect({
      first: target,
      second: rootBounds
    });
    const { viewport } = observation;
    const isClippedByViewport = this.root === null && viewport !== null && inRoot !== null;
    if (!isClippedByViewport) {
      return inRoot;
    }

    return intersect({
      first: inRoot,
      second: {
        x: target.x + viewport.x,
        y: target.y + viewport.y,
        width: viewport.width,
        height: viewport.height
      }
    });
  }

  private deliver() {
    const entries = this.takeRecords();
    const hasEntries = entries.length > 0;
    if (hasEntries) {
      this.callback(entries, this);
    }
  }
}
