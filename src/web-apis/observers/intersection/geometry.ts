import { DomErrorName } from "#src/web-apis/events/dom-exception.js";
import {
  emptyBox,
  type ObservedBox,
  type ObservedControl,
  type ObservedRectangle,
  rectangleOf
} from "#src/web-apis/observers/geometry.js";

const MAX_MARGIN_VALUES = 4;

const PERCENT = 100;

const MARGIN_VALUE = /^(-?\d+(?:\.\d+)?)(px|%)$/u;

export const DEFAULT_ROOT_MARGIN = "0px";

// The least `delay` of an observer that tracks visibility.
export const VISIBILITY_DELAY = 100;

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

// As the web's `long`: a whole number, and nothing under 0 delays.
/**
 * The delay option, checked and defaulted.
 *
 */
export function delayOf(delay: number | undefined) {
  const whole = Math.trunc(delay ?? 0);
  return Number.isFinite(whole) ? Math.max(whole, 0) : 0;
}

/**
 * Parses a root margin string into its four sides.
 *
 */
export function parseMargin(text: string) {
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

/**
 * A rectangle grown by the margins.
 *
 */
export function grow({ box, margin }: {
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

/**
 * The sorted thresholds of the options.
 *
 */
export function thresholdsOf(threshold: number | readonly number[] | undefined) {
  const list = [threshold ?? 0].flat();
  const isInvalid = list.some(value => !(value >= 0 && value <= 1));
  if (isInvalid) {
    throw new RangeError("a threshold is a number from 0 to 1");
  }

  return list.toSorted((first, second) => first - second);
}

/**
 * The bounds of the window that holds the target.
 *
 */
export function windowBoundsOf(control: ObservedControl) {
  const size = control.xamlRoot?.size;
  return size === undefined ? emptyBox() : {
    x: 0,
    y: 0,
    width: size.width,
    height: size.height
  };
}

/**
 * The bounds of a control in the coordinates of another.
 *
 */
export function boundsIn({ control, within }: {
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
