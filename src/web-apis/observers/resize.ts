import { requireContext } from "./context.ts";
import { controlOf, rectangleOf } from "./geometry.ts";
import type { ObservedControl, ObservedRectangle } from "./geometry.ts";

/** The boxes `ResizeObserver.observe` can be told to report. */
export const ResizeObserverBox = {
  CONTENT: "content-box",
  BORDER: "border-box",
  DEVICE_PIXEL_CONTENT: "device-pixel-content-box"
} as const;
/** One of the values of `ResizeObserverBox`. */
export type ResizeObserverBox = (typeof ResizeObserverBox)[keyof typeof ResizeObserverBox];

/** The options of `ResizeObserver.observe`. */
export interface ResizeObserverOptions {
  readonly box?: ResizeObserverBox;
}

/** One size, as `ResizeObserverSize`. */
export interface ResizeObserverSize {
  readonly inlineSize: number;
  readonly blockSize: number;
}

/** What a `ResizeObserver` reports about one element. */
export class ResizeObserverEntry {
  readonly target: object;
  readonly contentRect: ObservedRectangle;
  readonly contentBoxSize: readonly ResizeObserverSize[];
  readonly borderBoxSize: readonly ResizeObserverSize[];
  readonly devicePixelContentBoxSize: readonly ResizeObserverSize[];

  /** WinUI only: device pixels per device-independent pixel when the size was read (`XamlRoot.RasterizationScale`). */
  readonly rasterizationScale: number;

  constructor(init: {
    target: object;
    width: number;
    height: number;
    scale: number;
  }) {
    const { width, height, scale } = init;
    this.target = init.target;
    this.contentRect = rectangleOf({
      x: 0,
      y: 0,
      width,
      height
    });
    this.contentBoxSize = [{
      inlineSize: width,
      blockSize: height
    }];
    this.borderBoxSize = this.contentBoxSize;
    this.devicePixelContentBoxSize = [{
      inlineSize: Math.round(width * scale),
      blockSize: Math.round(height * scale)
    }];
    this.rasterizationScale = scale;
  }
}

interface ResizeObservation {
  readonly target: object;
  readonly control: ObservedControl;
  readonly box: ResizeObserverBox;
  readonly stop: () => void;
  width: number;
  height: number;
}

function sizeIn({ control, box }: {
  control: ObservedControl;
  box: ResizeObserverBox;
}) {
  const scale = control.xamlRoot?.rasterizationScale ?? 1;
  const isDevice = box === ResizeObserverBox.DEVICE_PIXEL_CONTENT;
  return {
    width: isDevice ? Math.round(control.actualWidth * scale) : control.actualWidth,
    height: isDevice ? Math.round(control.actualHeight * scale) : control.actualHeight,
    scale
  };
}

/** Calls back when an element's laid-out size changes: `SizeChanged` on the element's control. */
export class ResizeObserver {
  private readonly callback: (entries: ResizeObserverEntry[], observer: ResizeObserver) => void;
  private readonly observations = new Map<object, ResizeObservation>();

  constructor(callback: (entries: ResizeObserverEntry[], observer: ResizeObserver) => void) {
    requireContext();
    this.callback = callback;
  }

  /** Starts watching the element; its size is reported once as soon as it is not 0 by 0. */
  observe(target: object, options: ResizeObserverOptions = {}) {
    const control = controlOf(target);
    this.unobserve(target);
    const observation: ResizeObservation = {
      target,
      control,
      box: options.box ?? ResizeObserverBox.CONTENT,
      stop: control.onSizeChanged(() => this.check(observation)),
      width: 0,
      height: 0
    };
    this.observations.set(target, observation);
    requireContext().schedule(() => {
      const isStillObserved = this.observations.get(target) === observation;
      if (isStillObserved) {
        this.check(observation);
      }
    });
  }

  /** Stops watching the element. */
  unobserve(target: object) {
    this.observations.get(target)?.stop();
    this.observations.delete(target);
  }

  /** Stops watching every element. */
  disconnect() {
    for (const target of this.observations.keys()) {
      this.unobserve(target);
    }
  }

  private check(observation: ResizeObservation) {
    const { width, height, scale } = sizeIn(observation);
    const isSame = width === observation.width && height === observation.height;
    if (isSame) {
      return;
    }

    observation.width = width;
    observation.height = height;
    const control = observation.control;
    this.callback([
      new ResizeObserverEntry({
        target: observation.target,
        width: control.actualWidth,
        height: control.actualHeight,
        scale
      })
    ], this);
  }
}
