import type { NativeValue } from "#src/winrt/native-value.js";
import { sharedRectangle } from "#src/capture/region.js";
import { isRecord, read } from "#src/renderer/host/values/reflect.js";

/** A rectangle in device-independent pixels. */
export interface ObservedBox {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

/** What `EffectiveViewportChanged` carries: the visible part of the viewport, in the element's coordinates. */
export interface ViewportChange {
  readonly effectiveViewport: ObservedBox;
}

/**
 * What the observers need of a WinUI element: a `FrameworkElement` has all of
 * it. An observed target is the tree's element (what `bind:this` and
 * `@attach` give) or the control itself.
 */
export interface ObservedControl {
  readonly actualWidth: number;
  readonly actualHeight: number;
  onSizeChanged(listener: () => void): () => void;
  onLayoutUpdated?(listener: () => void): () => void;
  onEffectiveViewportChanged?(listener: (sender: unknown, args: ViewportChange) => void): () => void;
  transformToVisual?(visual: object | null): { transformBounds(rect: ObservedBox): ObservedBox };
  readonly xamlRoot?: {
    readonly rasterizationScale: number;
    readonly size: {
      readonly width: number;
      readonly height: number;
    };
    onChanged(listener: () => void): () => void;
  } | null;
}

/** The time, and a single wait: what keeps an `IntersectionObserver`'s `delay`. */
export interface ObserverTimer {
  /** Milliseconds on a clock that only moves forward. */
  now(): number;

  /** Runs `work` once after the wait; the returned function calls it off. */
  after(options: {
    milliseconds: number;
    work: () => void;
  }): () => void;
}

function isObservedControl(value: NativeValue): value is ObservedControl {
  return isRecord(value) && typeof value["actualWidth"] === "number" && typeof value["onSizeChanged"] === "function";
}

/** The control behind an observed target. */
export function controlOf(target: object) {
  const control = read(read(target, "native"), "control");
  const candidate = control ?? target;
  const isControl = isObservedControl(candidate);
  if (!isControl) {
    throw new TypeError("the target is not a WinUI element: pass an element of the tree or its control");
  }

  return candidate;
}

/** A box of nothing. */
export function emptyBox() {
  return {
    x: 0,
    y: 0,
    width: 0,
    height: 0
  };
}

/** A box with its edges, as `DOMRectReadOnly`. */
export function rectangleOf(box: ObservedBox) {
  return {
    ...box,
    top: box.y,
    left: box.x,
    right: box.x + box.width,
    bottom: box.y + box.height
  };
}

/** A rectangle with its edges, as `DOMRectReadOnly`. */
export type ObservedRectangle = ReturnType<typeof rectangleOf>;

/** What two boxes share, or null when they do not meet. */
export function intersect({ first, second }: {
  first: ObservedBox;
  second: ObservedBox;
}) {
  const shared = sharedRectangle({
    first,
    second
  });
  const isEmpty = shared.width < 0 || shared.height < 0;
  return isEmpty ? null : shared;
}
