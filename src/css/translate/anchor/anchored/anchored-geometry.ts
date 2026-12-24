import { AnchorUnit, readAnchorLength } from "#src/css/translate/anchor/anchor-word.js";
import type { AnchorTerm } from "#src/css/translate/anchor/anchor-word.js";
import { TryOrder } from "./anchored-box.ts";
import type { AnchoredBox } from "./anchored-box.ts";
import { alternative, LAST_LINE, rulesOf } from "./anchored-rules.ts";
import type { AxisRules, Rules } from "./anchored-rules.ts";

// Where an element placed by an anchor goes: CSS's insets, `position-area` and
// `position-try-fallbacks` over rectangles in the canvas's own coordinates.

/** A rectangle in px, in the coordinates of the canvas. */
export interface Rectangle {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

/** What the canvas and the anchors measure now. */
export interface Surroundings {
  /** What the box must stay in: the canvas, or the window for `position: fixed`. */
  readonly container: Rectangle;
  /** The size the element asks for, without its margins. */
  readonly desired: {
    readonly width: number;
    readonly height: number;
  };
  /** Where an anchor is; null for a name no element has. */
  anchorOf(name: string): Rectangle | null;
}

/** Where a box goes on one axis: null for a size its content or its rule decides. */
interface AxisPlace {
  readonly position: number;
  readonly size: number | null;
  readonly min: number | null;
  readonly max: number | null;
  /** How long the part of the canvas it may use is. */
  readonly room: number;
  readonly isFitting: boolean;
}

/** Where a box goes. */
interface Place {
  readonly horizontal: AxisPlace;
  readonly vertical: AxisPlace;
  readonly isFitting: boolean;
}

interface Range {
  readonly start: number;
  readonly end: number;
}

/** The ways a box lines up in its part of the canvas. */
const Align = {
  START: "start",
  END: "end",
  CENTER: "center",
  STRETCH: "stretch",
  ANCHOR_CENTER: "anchor-center"
} as const;
type Align = (typeof Align)[keyof typeof Align];

const AUTO = "auto";
const HALF = 2;
// Layout rounds to a pixel, so a box may measure a fraction more than the room made from it.
const TOLERANCE = 0.5;
const ALIGNS = new Map<string, Align>([
  ["start", Align.START],
  ["flex-start", Align.START],
  ["left", Align.START],
  ["end", Align.END],
  ["flex-end", Align.END],
  ["right", Align.END],
  ["center", Align.CENTER],
  ["stretch", Align.STRETCH],
  ["anchor-center", Align.ANCHOR_CENTER]
]);
const OPPOSITES = new Map<Align, Align>([[Align.START, Align.END], [Align.END, Align.START]]);

// One axis of a rectangle.
function rangeOf({ rectangle, isVertical }: {
  rectangle: Rectangle;
  isVertical: boolean;
}) {
  const start = isVertical ? rectangle.y : rectangle.x;
  return {
    start,
    end: start + (isVertical ? rectangle.height : rectangle.width)
  } satisfies Range;
}

// What lengths on one axis are read with: the rules' axis, where the canvas is, and the anchors.
interface Ruler {
  readonly rules: AxisRules;
  readonly isVertical: boolean;
  readonly container: Range;
  readonly surroundings: Surroundings;
  readonly anchor: string;
}

function anchorRange({ ruler, name }: {
  ruler: Ruler;
  name: string;
}) {
  const rectangle = ruler.surroundings.anchorOf(name || ruler.anchor);
  return rectangle === null ? null : rangeOf({
    rectangle,
    isVertical: ruler.isVertical
  });
}

function termPixels({ ruler, term, isFar }: {
  ruler: Ruler;
  term: AnchorTerm;
  isFar: boolean;
}) {
  const { container, rules, surroundings } = ruler;
  const isEdge = term.unit === AnchorUnit.EDGE;
  if (!isEdge) {
    const rectangle = surroundings.anchorOf(term.anchor || ruler.anchor);
    const isWidth = (term.unit === AnchorUnit.WIDTH) !== rules.isTraded;
    const length = isWidth ? rectangle?.width : rectangle?.height;
    return length ?? term.fallback;
  }

  const range = anchorRange({
    ruler,
    name: term.anchor
  });
  if (range === null) {
    return term.fallback;
  }

  const fraction = rules.isMirrored ? 1 - term.fraction : term.fraction;
  const edge = range.start + (range.end - range.start) * fraction;
  return isFar ? container.end - edge : edge - container.start;
}

// A length in px, or null for one nobody wrote, `auto`, a keyword, and one whose anchor is not there.
function pixelsOf({ ruler, value, isFar = false }: {
  ruler: Ruler;
  value: string | undefined;
  isFar?: boolean;
}) {
  const length = readAnchorLength(value ?? AUTO);
  if (length === null) {
    return null;
  }

  let { pixels } = length;
  for (const term of length.terms) {
    const measured = termPixels({
      ruler,
      term,
      isFar
    });
    if (measured === null) {
      return null;
    }

    pixels += measured * term.factor;
  }

  return pixels;
}

// The part of the canvas the box may use, before its insets.
function regionOf(ruler: Ruler) {
  const { rules, container } = ruler;
  const anchor = anchorRange({
    ruler,
    name: ""
  });
  const isWhole = rules.lines === null || anchor === null;
  if (isWhole) {
    return container;
  }

  const lines = [Math.min(container.start, anchor.start), anchor.start, anchor.end, Math.max(container.end, anchor.end)];
  const [from, to] = rules.lines;
  return {
    start: lines[from] ?? container.start,
    end: lines[to] ?? container.end
  } satisfies Range;
}

// Where a box leans in the cells of `position-area` it was given.
function alignmentInCells([from, to]: readonly [number, number]) {
  const isFromStart = from === 0;
  const isToEnd = to === LAST_LINE;
  if (isFromStart && isToEnd) {
    return Align.ANCHOR_CENTER;
  }

  const edge = isFromStart ? Align.END : Align.START;
  return isFromStart || isToEnd ? edge : Align.CENTER;
}

// In a cell of `position-area` a box leans on its anchor; between two insets it fills; else it stays at the inset it has.
function alignmentOf({ rules, near, far }: {
  rules: AxisRules;
  near: number | null;
  far: number | null;
}) {
  const { lines, self, isMirrored } = rules;
  const written = ALIGNS.get(self ?? "");
  const isBetween = near !== null && far !== null;
  const isAligned = written !== undefined && (lines !== null || isBetween || written === Align.ANCHOR_CENTER);
  if (isAligned) {
    return isMirrored ? OPPOSITES.get(written) ?? written : written;
  }

  if (lines !== null) {
    return alignmentInCells(lines);
  }

  const edge = near === null && far !== null ? Align.END : Align.START;
  return isBetween ? Align.STRETCH : edge;
}

function positionIn({ align, inner, size, anchor }: {
  align: Align;
  inner: Range;
  size: number;
  anchor: Range | null;
}) {
  switch (align) {
    case Align.END:
      return inner.end - size;
    case Align.CENTER:
      return (inner.start + inner.end - size) / HALF;
    case Align.ANCHOR_CENTER: {
      const around = anchor ?? inner;
      return (around.start + around.end - size) / HALF;
    }
    default:
      return inner.start;
  }
}

function placeAxis(ruler: Ruler) {
  const { rules, isVertical, container, surroundings } = ruler;
  const near = pixelsOf({
    ruler,
    value: rules.near
  });
  const far = pixelsOf({
    ruler,
    value: rules.far,
    isFar: true
  });
  const region = regionOf(ruler);
  const nearMargin = pixelsOf({
    ruler,
    value: rules.nearMargin
  }) ?? 0;
  const farMargin = pixelsOf({
    ruler,
    value: rules.farMargin
  }) ?? 0;
  const inner = {
    start: region.start + (near ?? 0) + nearMargin,
    end: region.end - (far ?? 0) - farMargin
  } satisfies Range;
  const room = inner.end - inner.start;
  const align = alignmentOf({
    rules,
    near,
    far
  });
  const written = pixelsOf({
    ruler,
    value: rules.size
  });
  const isFilling = align === Align.STRETCH && (rules.size === undefined || rules.size === AUTO || rules.size === Align.STRETCH);
  const filled = isFilling ? Math.max(0, room) : null;
  const size = written ?? filled;
  const actual = size ?? (isVertical ? surroundings.desired.height : surroundings.desired.width);
  const position = positionIn({
    align,
    inner,
    size: actual,
    anchor: anchorRange({
      ruler,
      name: ""
    })
  });
  // A box beside its anchor is kept in the canvas where it can be, as CSS shifts one that overflows
  const isShifted = (rules.lines !== null || align === Align.ANCHOR_CENTER) && actual <= container.end - container.start;
  return {
    position: isShifted ? Math.min(Math.max(position, container.start), container.end - actual) : position,
    size,
    min: pixelsOf({
      ruler,
      value: rules.min
    }),
    max: pixelsOf({
      ruler,
      value: rules.max
    }),
    room,
    isFitting: actual <= room + TOLERANCE
  } satisfies AxisPlace;
}

function placeOf({ rules, surroundings }: {
  rules: Rules;
  surroundings: Surroundings;
}) {
  const [horizontal, vertical] = [false, true].map(isVertical => placeAxis({
    rules: isVertical ? rules.vertical : rules.horizontal,
    isVertical,
    container: rangeOf({
      rectangle: surroundings.container,
      isVertical
    }),
    surroundings,
    anchor: rules.anchor
  }));
  return horizontal === undefined || vertical === undefined ? null : {
    horizontal,
    vertical,
    isFitting: horizontal.isFitting && vertical.isFitting
  } satisfies Place;
}

/**
 * Where the box goes: as its rules say when it fits, else the first of its
 * other places that does (the roomiest first when `position-try-order` asks),
 * else as its rules say.
 */
export function placeBox({ box, surroundings }: {
  box: AnchoredBox;
  surroundings: Surroundings;
}) {
  const own = placeOf({
    rules: rulesOf(box.values),
    surroundings
  });
  const others = box.fallbacks.flatMap(fallback => placeOf({
    rules: alternative({
      values: box.values,
      fallback
    }),
    surroundings
  }) ?? []);
  const places = own === null ? others : [own, ...others];
  const isInOrder = box.order === TryOrder.NORMAL;
  const axis = box.order === TryOrder.MOST_HEIGHT ? "vertical" : "horizontal";
  const ordered = isInOrder ? places : places.toSorted((first, second) => second[axis].room - first[axis].room);
  return ordered.find(place => place.isFitting) ?? own;
}
