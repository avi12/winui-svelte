import type { StickyPin } from "#src/css/translate/sticky/sticky-lifecycle.js";
import type { FlowingGrid } from "./grid-flow-properties.ts";
import { placeChildren } from "./grid-flow.ts";
import type { Cell } from "./grid-flow.ts";
import { acrossTracks, totalPixels } from "./auto-repeat.ts";
import type { Room } from "./auto-repeat.ts";

// A grid the window fills: its children are placed again when one comes, goes
// or changes its span, and given their places back when it stops. Apart from
// WinUI so this runs under `node --test`.

/** What filling asks of a grid; a child is a projection to release. */
export interface FlowSurface<Child> {
  children(): readonly Child[];
  /** What tells one child from another, whatever wrapper stands for it. */
  identityOf(child: Child): unknown;
  /** The child's place by its rules, null on the axes they leave to the flow. */
  cellOf(child: Child): Cell;
  place(input: {
    child: Child;
    cell: Cell<number>;
  }): void;
  /** Gives back the axes the flow placed a child on. */
  clear(child: Child): void;
  setTracks(input: {
    target: "columns" | "rows";
    lengths: readonly string[];
  }): void;
  /** The room across the flow, given what the tracks there now need of it in px. */
  room(needed: number): Room;
  release(child: Child): void;
}

function keyOf({ row, column }: Cell) {
  return [row.start, row.span, column.start, column.span].join(",");
}

// The listed tracks, then the added ones in turn until there are enough.
function extended({ listed, added, count }: {
  listed: readonly string[];
  added: readonly string[];
  count: number;
}) {
  const missing = Math.max(0, count - listed.length);
  return [...listed, ...Array.from({ length: missing }, (_unused, i) => added[i % added.length] ?? "Auto")];
}

// A place that runs to the last track, or past it, ends there.
function clamped({ place, count }: {
  place: Cell["row"];
  count: number;
}) {
  const first = place.start ?? 1;
  const isLong = first <= count && first + place.span - 1 > count;
  return isLong ? {
    ...place,
    span: count - first + 1
  } : place;
}

function endOf(places: readonly Cell<number>["row"][]) {
  return Math.max(0, ...places.map(({ start, span }) => start + span - 1));
}

/** Fills the grid and keeps it filled; `refresh` runs after each layout. */
export function flowChildren<Child>({ grid, surface }: {
  grid: FlowingGrid;
  surface: FlowSurface<Child>;
}) {
  let known = "";
  let needed = 0;
  let held: readonly Child[] = [];
  const identities = new Map<unknown, number>();

  function identityKey(child: Child) {
    const identity = surface.identityOf(child);
    const number = identities.get(identity) ?? identities.size;
    identities.set(identity, number);
    return number;
  }

  function hold(children: readonly Child[]) {
    const kept = new Set(children.map(child => surface.identityOf(child)));
    for (const child of held) {
      const hasLeft = !kept.has(surface.identityOf(child));
      if (hasLeft) {
        surface.clear(child);
      }

      surface.release(child);
    }

    held = children;
  }

  function clampedCell({ cell, count }: {
    cell: Cell;
    count: number;
  }) {
    const isRepeating = grid.repeat !== null;
    if (!isRepeating) {
      return cell;
    }

    return grid.isColumn ? {
      ...cell,
      row: clamped({
        place: cell.row,
        count
      })
    } : {
      ...cell,
      column: clamped({
        place: cell.column,
        count
      })
    };
  }

  // How many tracks across the children take when they are all on one line.
  function usedBy(cells: readonly Cell[]) {
    let used = 0;
    for (const { row, column } of cells) {
      const { start, span } = grid.isColumn ? row : column;
      used = start === null ? used + span : Math.max(used, start + span - 1);
    }

    return used;
  }

  function writeTracks({ cells, tracks }: {
    cells: readonly Cell<number>[];
    tracks: readonly string[];
  }) {
    const [along, across] = grid.isColumn ? ["columns", "rows"] as const : ["rows", "columns"] as const;
    surface.setTracks({
      target: along,
      lengths: extended({
        listed: grid.listed,
        added: grid.added,
        count: endOf(cells.map(({ row, column }) => grid.isColumn ? column : row))
      })
    });
    const acrossCount = endOf(cells.map(({ row, column }) => grid.isColumn ? row : column));
    const isWritten = tracks.length > 0 || acrossCount > 1;
    if (isWritten) {
      surface.setTracks({
        target: across,
        lengths: extended({
          listed: tracks,
          added: [],
          count: acrossCount
        })
      });
    }
  }

  return {
    refresh() {
      const children = surface.children();
      const own = children.map(child => surface.cellOf(child));
      const room = surface.room(needed);
      const tracks = acrossTracks({
        grid,
        room,
        used: usedBy(own)
      });
      needed = totalPixels(tracks) + room.gap * (tracks.length - 1);
      const cells = own.map(cell => clampedCell({
        cell,
        count: tracks.length
      }));
      const key = [tracks.length, ...children.map((child, i) => `${identityKey(child)}:${cells[i] === undefined ? "" : keyOf(cells[i])}`)].join(" ");
      hold(children);
      const isSame = key === known;
      if (isSame) {
        return;
      }

      known = key;
      const placed = placeChildren({
        children: cells,
        flow: grid,
        tracks: tracks.length
      });
      for (const [i, child] of children.entries()) {
        const cell = placed[i];
        const isPlaced = cell !== undefined;
        if (isPlaced) {
          surface.place({
            child,
            cell
          });
        }
      }

      writeTracks({
        cells: placed,
        tracks
      });
    },
    release() {
      for (const child of held) {
        surface.clear(child);
        surface.release(child);
      }

      held = [];
      known = "";
    }
  } satisfies StickyPin;
}
