// Where the items of a wrapping line layout go, apart from WinUI so it is tested
// under `node --test`.

import { WrapAlign, WrapSpread } from "./wrap-write.ts";
import type { Wrap } from "./wrap-write.ts";

/** A length along the lines (main) and across them (cross), in px. */
export interface FlowSize {
  readonly main: number;
  readonly cross: number;
}

/** An item of a line layout; `align` overrides the lines' `alignItems`. */
export interface FlowItem extends FlowSize {
  readonly align?: WrapAlign | null;
}

/** How lines and items are placed; the start of everything when left out. */
export type Arrangement = Partial<Pick<Wrap, "isReversed" | "isCrossReversed" | "justify" | "alignItems" | "alignContent">>;

interface Line {
  /** The index after the line's last item. */
  end: number;
  main: number;
  cross: number;
  count: number;
}

// What layout rounding leaves over must not push an item that fits to the next line.
const TOLERANCE = 0.01;
const HALF = 0.5;

function isEmpty({ main, cross }: FlowSize) {
  return main === 0 && cross === 0;
}

// An item of no size (a collapsed one) takes no gap.
function breakLines({ available, sizes, gap }: {
  available: number;
  sizes: readonly FlowSize[];
  gap: number;
}) {
  let line: Line = {
    end: 0,
    main: 0,
    cross: 0,
    count: 0
  };
  const lines = [line];
  for (const [iItem, size] of sizes.entries()) {
    const isCollapsed = isEmpty(size);
    if (!isCollapsed) {
      const isOverflowing = line.count > 0 && line.main + gap + size.main > available + TOLERANCE;
      if (isOverflowing) {
        line = {
          end: iItem,
          main: 0,
          cross: 0,
          count: 0
        };
        lines.push(line);
      }

      line.main += (line.count > 0 ? gap : 0) + size.main;
      line.cross = Math.max(line.cross, size.cross);
      line.count++;
    }

    line.end = iItem + 1;
  }

  return lines;
}

// Where the first of `count` things goes in `free` space, and what is added between two of them.
function spread({ how, free, count }: {
  how: WrapSpread;
  free: number;
  count: number;
}) {
  const isOverflowing = free < 0;
  const centered = {
    lead: free * HALF,
    between: 0
  };
  const atStart = {
    lead: 0,
    between: 0
  };
  switch (how) {
    case WrapSpread.FLEX_END:
      return {
        lead: free,
        between: 0
      };
    case WrapSpread.CENTER:
      return centered;
    case WrapSpread.BETWEEN: {
      const isSpreadable = !isOverflowing && count > 1;
      return isSpreadable ? {
        lead: 0,
        between: free / (count - 1)
      } : atStart;
    }

    case WrapSpread.AROUND:
      return isOverflowing || count === 0 ? centered : {
        lead: free / count * HALF,
        between: free / count
      };
    case WrapSpread.EVENLY:
      return isOverflowing ? centered : {
        lead: free / (count + 1),
        between: free / (count + 1)
      };
    default:
      return atStart;
  }
}

// `start` and `end` name a side, so they trade places where the layout is mirrored.
function relative({ how, isMirrored }: {
  how: WrapSpread;
  isMirrored: boolean;
}) {
  const isStart = how === WrapSpread.START;
  const isSide = isStart || how === WrapSpread.END;
  if (!isSide) {
    return how;
  }

  return isStart === isMirrored ? WrapSpread.FLEX_END : WrapSpread.FLEX_START;
}

// The share of a line's spare room that goes before the item, counted from the lines' start.
function factorOf({ align, isMirrored }: {
  align: WrapAlign;
  isMirrored: boolean;
}) {
  switch (align) {
    case WrapAlign.CENTER:
      return HALF;
    case WrapAlign.FLEX_END:
      return 1;
    case WrapAlign.START:
      return isMirrored ? 1 : 0;
    case WrapAlign.END:
      return isMirrored ? 0 : 1;
    default:
      return 0;
  }
}

// What every line is placed with, and where the placed items go.
interface Placement extends Required<Pick<Arrangement, "isReversed" | "isCrossReversed" | "alignItems">> {
  positions: FlowSize[];
  sizes: readonly FlowItem[];
  available: number;
  room: number;
  gap: number;
  along: WrapSpread;
}

// Places the items of one line, which starts at `start` and is `cross` thick.
function placeLine({ placement, line, start, cross }: {
  placement: Placement;
  line: Line;
  start: number;
  cross: number;
}) {
  const { positions, sizes, available, room, isReversed, isCrossReversed } = placement;
  const { lead, between } = spread({
    how: placement.along,
    free: available - line.main,
    count: line.count
  });
  let main = lead;
  let hasItem = false;
  while (positions.length < line.end) {
    const size = sizes[positions.length] ?? {
      main: 0,
      cross: 0
    };
    const isCollapsed = isEmpty(size);
    const gap = hasItem && !isCollapsed ? placement.gap + between : 0;
    const itemStart = main + gap;
    const offset = isCollapsed ? 0 : (cross - size.cross) * factorOf({
      align: size.align ?? placement.alignItems,
      isMirrored: isCrossReversed
    });
    const itemCross = start + offset;
    positions.push({
      main: isReversed ? available - itemStart - size.main : itemStart,
      cross: isCrossReversed ? room - itemCross - size.cross : itemCross
    });

    if (!isCollapsed) {
      main = itemStart + size.main;
      hasItem = true;
    }
  }
}

/**
 * Lays items out in lines no longer than `available`, as flex wrapping does.
 * `crossAvailable` is the room across the lines, null when it follows them;
 * `extent` is how far the lines reach across on their own.
 */
export function flow({ available, crossAvailable = null, sizes, gaps, arrangement = {} }: {
  available: number;
  crossAvailable?: number | null;
  sizes: readonly FlowItem[];
  gaps: FlowSize;
  arrangement?: Arrangement;
}) {
  const {
    isReversed = false,
    isCrossReversed = false,
    justify = WrapSpread.FLEX_START,
    alignItems = WrapAlign.FLEX_START,
    alignContent = WrapSpread.FLEX_START
  } = arrangement;
  const lines = breakLines({
    available,
    sizes,
    gap: gaps.main
  });
  let extent = gaps.cross * (lines.length - 1);
  for (const line of lines) {
    extent += line.cross;
  }

  const room = crossAvailable ?? extent;
  const content = relative({
    how: alignContent,
    isMirrored: isCrossReversed
  });
  const stretch = content === WrapSpread.STRETCH ? Math.max(room - extent, 0) / lines.length : 0;
  const across = spread({
    how: content,
    free: room - extent,
    count: lines.length
  });
  const placement: Placement = {
    positions: [],
    sizes,
    available,
    room,
    gap: gaps.main,
    isReversed,
    isCrossReversed,
    alignItems,
    along: relative({
      how: justify,
      isMirrored: isReversed
    })
  };
  let lineStart = across.lead;
  for (const line of lines) {
    const cross = line.cross + stretch;
    placeLine({
      placement,
      line,
      start: lineStart,
      cross
    });
    lineStart += cross + gaps.cross + across.between;
  }

  return {
    positions: placement.positions,
    extent
  };
}
