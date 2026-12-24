import type { Placement } from "./grid-lines.ts";

/** The way `grid-auto-flow` fills a grid. */
export interface GridFlow {
  /** Whether it fills a column before the next (`column`), else a row. */
  readonly isColumn: boolean;
  /** Whether a later child may go back to a hole an earlier one left (`dense`). */
  readonly isDense: boolean;
}

/** Where a child is on both axes. */
export interface Cell<Along extends number | null = number | null> {
  readonly row: Placement & {
    readonly start: Along;
  };
  readonly column: Placement & {
    readonly start: Along;
  };
}

// A child in the terms of the flow: `minor` runs along the lines it fills one after another (`major`).
interface Item {
  readonly major: Placement;
  readonly minor: Placement;
}

interface Spot {
  readonly major: number;
  readonly minor: number;
}

function key({ major, minor }: Spot) {
  return `${major},${minor}`;
}

function cellsOf({ item, spot }: {
  item: Item;
  spot: Spot;
}) {
  return Array.from({ length: item.major.span }, (_unused, iMajor) => (
    Array.from({ length: item.minor.span }, (_empty, iMinor) => key({
      major: spot.major + iMajor,
      minor: spot.minor + iMinor
    }))
  )).flat();
}

// The grid as the children fill it: which cells are taken, and the first free spot from a cursor.
function createBoard(size: number) {
  const taken = new Set<string>();

  function isFree({ item, spot }: {
    item: Item;
    spot: Spot;
  }) {
    return cellsOf({
      item,
      spot
    }).every(cell => !taken.has(cell));
  }

  return {
    take({ item, spot }: {
      item: Item;
      spot: Spot;
    }) {
      for (const cell of cellsOf({
        item,
        spot
      })) {
        taken.add(cell);
      }

      return spot;
    },
    // Along one line, as far as it takes
    alongLine({ item, major, from }: {
      item: Item;
      major: number;
      from: number;
    }) {
      let minor = from;
      while (!isFree({
        item,
        spot: {
          major,
          minor
        }
      })) {
        minor++;
      }

      return {
        major,
        minor
      } satisfies Spot;
    },
    // Line after line from the cursor; a child that names its place on the line only looks there
    fromCursor({ item, cursor }: {
      item: Item;
      cursor: Spot;
    }) {
      const { start } = item.minor;
      const isFixed = start !== null;
      const isPassed = isFixed && start < cursor.minor;
      const first = {
        major: cursor.major + (isPassed ? 1 : 0),
        minor: start ?? cursor.minor
      } satisfies Spot;
      function isPlace(spot: Spot) {
        const isInside = isFixed || spot.minor + item.minor.span - 1 <= size;
        return isInside && isFree({
          item,
          spot
        });
      }

      let spot: Spot = first;
      while (!isPlace(spot)) {
        const next = spot.minor + 1;
        const isNextLine = isFixed || next + item.minor.span - 1 > size;
        spot = isNextLine ? {
          major: spot.major + 1,
          minor: start ?? 1
        } : {
          major: spot.major,
          minor: next
        };
      }

      return spot;
    }
  };
}

function endOf({ start, span }: Placement) {
  return (start ?? 1) + span - 1;
}

/**
 * CSS's automatic placement: the children with both lines first, then the ones
 * that name the line they fill, then the rest in order from a cursor that only
 * moves forward unless the flow is dense. `tracks` is how many explicit tracks
 * there are across the flow.
 */
export function placeChildren({ children, flow, tracks }: {
  children: readonly Cell[];
  flow: GridFlow;
  tracks: number;
}) {
  const items = children.map(({ row, column }) => flow.isColumn ? {
    major: column,
    minor: row
  } satisfies Item : {
    major: row,
    minor: column
  } satisfies Item);
  const size = Math.max(1, tracks, ...items.map(({ minor }) => endOf(minor)));
  const board = createBoard(size);
  const spots = new Map<Item, Spot>();
  for (const item of items) {
    const { major, minor } = item;
    const isFixed = major.start !== null && minor.start !== null;
    if (isFixed) {
      spots.set(
        item, board.take({
        item,
        spot: {
          major: major.start,
          minor: minor.start
        }
      })
      );
    }
  }

  const lineEnds = new Map<number, number>();
  for (const item of items) {
    const { start } = item.major;
    const isOnLine = start !== null && item.minor.start === null;
    if (isOnLine) {
      const spot = board.take({
        item,
        spot: board.alongLine({
          item,
          major: start,
          from: flow.isDense ? 1 : lineEnds.get(start) ?? 1
        })
      });
      lineEnds.set(start, spot.minor + item.minor.span);
      spots.set(item, spot);
    }
  }

  let cursor: Spot = {
    major: 1,
    minor: 1
  };
  for (const item of items.filter(candidate => !spots.has(candidate))) {
    cursor = board.take({
      item,
      spot: board.fromCursor({
        item,
        cursor: flow.isDense ? {
          major: 1,
          minor: 1
        } : cursor
      })
    });
    spots.set(item, cursor);
  }

  return items.map(item => {
    const spot = spots.get(item) ?? cursor;
    const major = {
      start: spot.major,
      span: item.major.span
    };
    const minor = {
      start: spot.minor,
      span: item.minor.span
    };
    return flow.isColumn ? {
      row: minor,
      column: major
    } satisfies Cell<number> : {
      row: major,
      column: minor
    } satisfies Cell<number>;
  });
}
