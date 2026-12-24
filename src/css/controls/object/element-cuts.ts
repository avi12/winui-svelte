import { write } from "#src/renderer/host/values/reflect.js";
import { RectangleGeometry } from "#winui/microsoft/ui/xaml/media/RectangleGeometry";

// The rectangles an element is cut to: the box of an image larger than it
// (`object-fit: cover`), and what `overflow: hidden` leaves of an element. They
// are the element's Clip, unless its visual has a clip of its own (`clip-path`,
// `corner-shape`): WinUI ends the process of an element that has both, so that
// clip then cuts to the rectangles as well.

const CLIP = "clip";

/** What cuts an element. */
export const CutSource = {
  OBJECT: "object",
  OVERFLOW: "overflow"
} as const;

/** One of the `CutSource` values. */
export type CutSource = (typeof CutSource)[keyof typeof CutSource];

/** A rectangle in px from the top left of an element. */
export interface Cut {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

const cuts = new WeakMap<object, Map<CutSource, Cut>>();
const clippedVisuals = new WeakSet<object>();
const listeners = new WeakMap<object, Set<() => void>>();

/** The box an element's image is cut to, or undefined for an element as large as its box. */
export function objectBoxOf(control: object) {
  return cuts.get(control)?.get(CutSource.OBJECT);
}

/** What every rectangle an element is cut to leaves of it, or undefined for one that is whole. */
export function cutOf(control: object) {
  const [first, ...others] = cuts.get(control)?.values() ?? [];
  let whole = first;
  for (const cut of others) {
    const known: Cut = whole ?? cut;
    const [x, y] = [Math.max(known.x, cut.x), Math.max(known.y, cut.y)];
    whole = {
      x,
      y,
      width: Math.max(0, Math.min(known.x + known.width, cut.x + cut.width) - x),
      height: Math.max(0, Math.min(known.y + known.height, cut.y + cut.height) - y)
    };
  }

  return whole;
}

function apply(control: object) {
  const cut = clippedVisuals.has(control) ? undefined : cutOf(control);
  const isWhole = cut === undefined;
  if (isWhole) {
    write(control, CLIP, null);
    return;
  }

  const rectangle = new RectangleGeometry();
  rectangle.rect = cut;
  write(control, CLIP, rectangle);
}

/** Cuts an element to a rectangle of one source, or no more for null. */
export function setCut({ control, source, cut }: {
  control: object;
  source: CutSource;
  cut: Cut | null;
}) {
  const known = cuts.get(control) ?? new Map<CutSource, Cut>();
  if (cut === null) {
    known.delete(source);
  } else {
    known.set(source, cut);
  }

  cuts.set(control, known);
  apply(control);
  for (const listener of listeners.get(control) ?? []) {
    listener();
  }
}

/** Calls the listener as what an element is cut to changes; returns what stops it. */
export function watchCuts({ control, listener }: {
  control: object;
  listener: () => void;
}) {
  const known = listeners.get(control) ?? new Set();
  listeners.set(control, known.add(listener));
  return () => {
    known.delete(listener);
  };
}

/** Says whether the visual of an element has a clip, which then cuts to the rectangles too. */
export function setVisualClipped({ control, isClipped }: {
  control: object;
  isClipped: boolean;
}) {
  const isUnchanged = clippedVisuals.has(control) === isClipped;
  if (isUnchanged) {
    return;
  }

  if (isClipped) {
    clippedVisuals.add(control);
  } else {
    clippedVisuals.delete(control);
  }

  if (cuts.has(control)) {
    apply(control);
  }
}
