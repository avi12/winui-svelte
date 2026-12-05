// Where the items of a wrapping line layout go, apart from WinUI so it is tested
// under `node --test`.

/** A length along the lines (main) and across them (cross), in px. */
export interface FlowSize {
  readonly main: number;
  readonly cross: number;
}

// What layout rounding leaves over must not push an item that fits to the next line.
const TOLERANCE = 0.01;

/**
 * Lays items out in lines no longer than `available`, as `flex-wrap: wrap` does
 * with items at the start of their line. An item of no size (a collapsed one)
 * takes no gap. `extent` is how far the lines reach across.
 */
export function flow({ available, sizes, gaps }: {
  available: number;
  sizes: readonly FlowSize[];
  gaps: FlowSize;
}) {
  let main = 0;
  let cross = 0;
  let lineSize = 0;
  let hasItem = false;
  const positions = sizes.map(size => {
    const isEmpty = size.main === 0 && size.cross === 0;
    if (isEmpty) {
      return {
        main,
        cross
      };
    }

    let start = hasItem ? main + gaps.main : 0;
    const isOverflowing = hasItem && start + size.main > available + TOLERANCE;
    if (isOverflowing) {
      cross += lineSize + gaps.cross;
      lineSize = 0;
      start = 0;
    }

    main = start + size.main;
    lineSize = Math.max(lineSize, size.cross);
    hasItem = true;
    return {
      main: start,
      cross
    };
  });
  return {
    positions,
    extent: cross + lineSize
  };
}
