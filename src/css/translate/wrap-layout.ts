// What a pass over a wrapping canvas reads and writes, apart from WinUI so that
// writing only differences and undoing every write are tested under `node --test`.

import type { StickyPin } from "./sticky-lifecycle.ts";
import { flow } from "./wrap-geometry.ts";
import { WrapDirection } from "./wrap-write.ts";
import type { Wrap } from "./wrap-write.ts";

/** A coordinate of a canvas child. */
export const WrapAxis = {
  X: "x",
  Y: "y"
} as const;

/** A value of `WrapAxis`. */
export type WrapAxis = typeof WrapAxis[keyof typeof WrapAxis];

/** What wrapping asks of a canvas. A child is a wrapper of its own, so it is released after use. */
export interface WrapContainer<Child> {
  /** The canvas's width (for rows) or height (for columns). */
  available(): number;
  children(): Child[];
  contains(child: Child): boolean;
  size(child: Child): {
    width: number;
    height: number;
  };
  position(input: {
    child: Child;
    axis: WrapAxis;
  }): number;
  place(input: {
    child: Child;
    axis: WrapAxis;
    value: number;
  }): void;
  /** Clears both coordinates of a child. */
  clear(child: Child): void;
  release(child: Child): void;
  /** Whether the canvas has a height (for rows) or width (for columns) of its own, asked before the first write. */
  isExtentAuthored(): boolean;
  setExtent(value: number): void;
  clearExtent(): void;
}

/** Wraps the children of a canvas: `refresh` writes only what differs, `release` clears all it wrote. */
export function wrapChildren<Child>({ container, wrap }: {
  container: WrapContainer<Child>;
  wrap: Wrap;
}) {
  const isRow = wrap.direction === WrapDirection.ROW;
  const gaps = {
    main: isRow ? wrap.columnGap : wrap.rowGap,
    cross: isRow ? wrap.rowGap : wrap.columnGap
  };
  const measured: number[] = [];
  let layout: ReturnType<typeof flow> | null = null;
  let placed: Child[] = [];
  let extent: number | null = null;

  // The layout of what was measured last, computed again only when a number differs.
  function layoutOf(children: readonly Child[]) {
    const available = container.available();
    let isChanged = measured.length !== children.length * 2 + 1 || measured[0] !== available;
    measured.length = children.length * 2 + 1;
    measured[0] = available;
    for (const [iChild, child] of children.entries()) {
      const { width, height } = container.size(child);
      const main = isRow ? width : height;
      const cross = isRow ? height : width;
      isChanged ||= measured[iChild * 2 + 1] !== main || measured[iChild * 2 + 2] !== cross;
      measured[iChild * 2 + 1] = main;
      measured[iChild * 2 + 2] = cross;
    }

    const isStale = isChanged || layout === null;
    if (isStale) {
      layout = flow({
        available,
        gaps,
        sizes: children.map((_child, iChild) => ({
          main: measured[iChild * 2 + 1] ?? 0,
          cross: measured[iChild * 2 + 2] ?? 0
        }))
      });
    }

    return layout;
  }

  function write({ child, axis, value }: {
    child: Child;
    axis: WrapAxis;
    value: number;
  }) {
    const isDifferent = container.position({
      child,
      axis
    }) !== value;
    if (isDifferent) {
      container.place({
        child,
        axis,
        value
      });
    }
  }

  // A child that left the canvas keeps no coordinate; every wrapper of the last pass is let go.
  function forget(isDeparted: (child: Child) => boolean) {
    for (const child of placed) {
      const shouldClear = isDeparted(child);
      if (shouldClear) {
        container.clear(child);
      }

      container.release(child);
    }

    placed = [];
  }

  return {
    refresh() {
      forget(child => !container.contains(child));
      placed = container.children();
      // Before the first layout there is no line length to wrap at.
      const isUnmeasured = !(container.available() > 0);
      if (isUnmeasured) {
        return;
      }

      const result = layoutOf(placed);
      for (const [iChild, child] of placed.entries()) {
        const position = result?.positions[iChild];
        const isMissing = position === undefined;
        if (isMissing) {
          continue;
        }

        write({
          child,
          axis: WrapAxis.X,
          value: isRow ? position.main : position.cross
        });
        write({
          child,
          axis: WrapAxis.Y,
          value: isRow ? position.cross : position.main
        });
      }

      const next = result?.extent ?? 0;
      const isExtentWanted = extent !== next && (extent !== null || !container.isExtentAuthored());
      if (isExtentWanted) {
        container.setExtent(next);
        extent = next;
      }
    },
    release() {
      // Children that came since the last pass have nothing to clear; those that left are still held.
      forget(() => true);
      const hasExtent = extent !== null;
      if (hasExtent) {
        container.clearExtent();
        extent = null;
      }
    }
  } satisfies StickyPin;
}
