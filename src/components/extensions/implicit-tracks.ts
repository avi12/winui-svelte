import { gridLengthOf } from "#src/components/convert.js";
import { ColumnDefinition, Grid, RowDefinition } from "#src/components/generated/bindings.js";
import type { UIElement } from "#src/components/generated/bindings.js";
import type { DependencyProperty } from "#winui/microsoft/ui/xaml/DependencyProperty";
import { IReference_Int32 } from "#winui/windows/foundation/IReference_Int32";
import { guarded } from "#src/runtime/ui-errors.js";
import { PanelChange, watchPanel } from "#src/renderer/host/core/panel-watch.js";

// A CSS grid gives a child placed past its defined tracks implicit ones,
// sized auto (grid-auto-rows and grid-auto-columns are auto by default); a
// WinUI Grid puts that child in its last track instead, on top of the others.
// So the Grid keeps as many auto definitions after its explicit ones as its
// children reach, recounted when its children, their placement or its
// explicit tracks change. A grid whose children all sit in its first track
// keeps no definition: WinUI's one implicit track is the same.

const AUTO = "Auto";

// A child's Grid.Row, Grid.Column or span: the children are read as UIElements,
// which Grid's typed getters do not take
function placement({ child, property }: {
  child: UIElement;
  property: DependencyProperty;
}) {
  return IReference_Int32.from(child.getValue(property)).value;
}

const AXES = [
  {
    position: Grid.rowProperty,
    span: Grid.rowSpanProperty,
    count: (grid: Grid) => grid.rowDefinitions.size,
    reach: (child: UIElement) => placement({
      child,
      property: Grid.rowProperty
    }) + placement({
      child,
      property: Grid.rowSpanProperty
    }),
    append(grid: Grid) {
      const definition = new RowDefinition();
      definition.height = gridLengthOf(AUTO);
      grid.rowDefinitions.append(definition);
    },
    removeLast: (grid: Grid) => grid.rowDefinitions.removeAtEnd()
  },
  {
    position: Grid.columnProperty,
    span: Grid.columnSpanProperty,
    count: (grid: Grid) => grid.columnDefinitions.size,
    reach: (child: UIElement) => placement({
      child,
      property: Grid.columnProperty
    }) + placement({
      child,
      property: Grid.columnSpanProperty
    }),
    append(grid: Grid) {
      const definition = new ColumnDefinition();
      definition.width = gridLengthOf(AUTO);
      grid.columnDefinitions.append(definition);
    },
    removeLast: (grid: Grid) => grid.columnDefinitions.removeAtEnd()
  }
] as const;

const PLACEMENT_PROPERTIES = AXES.flatMap(axis => [axis.position, axis.span]);

type Axis = typeof AXES[number];

// Returns how many definitions of the axis this module now holds after the
// explicit ones; `added` is how many it held.
function settle({ grid, axis, added }: {
  grid: Grid;
  axis: Axis;
  added: number;
}) {
  const explicit = axis.count(grid) - added;
  let reached = 0;
  for (const child of grid.children) {
    reached = Math.max(reached, axis.reach(child));
  }

  const isOneTrack = explicit === 0 && reached <= 1;
  const wanted = isOneTrack ? 0 : Math.max(0, reached - explicit);
  for (let i = added; i < wanted; i++) {
    axis.append(grid);
  }

  for (let i = wanted; i < added; i++) {
    axis.removeLast(grid);
  }

  return wanted;
}

/** Keeps the Grid's implicit tracks in step with where its children are placed; returns the function that stops it. */
export function keepImplicitTracks(grid: Grid) {
  const added = AXES.map(() => 0);
  let stopChildren: (() => void)[] = [];
  let isQueued = false;

  function recount() {
    isQueued = false;
    for (const [iAxis, axis] of AXES.entries()) {
      added[iAxis] = settle({
        grid,
        axis,
        added: added[iAxis] ?? 0
      });
    }
  }

  function queue() {
    if (isQueued) {
      return;
    }

    isQueued = true;
    queueMicrotask(
      guarded({
        origin: "grid implicit tracks",
        callback: recount
      })
    );
  }

  function unwatchChildren() {
    for (const stop of stopChildren) {
      stop();
    }

    stopChildren = [];
  }

  // Every child again: a WinRT object read twice need not be the same wrapper
  function watchChildren() {
    unwatchChildren();
    for (const child of grid.children) {
      for (const property of PLACEMENT_PROPERTIES) {
        const token = child.registerPropertyChangedCallback(property, queue);
        stopChildren.push(() => child.unregisterPropertyChangedCallback(property, token));
      }
    }
  }

  const stopWatching = watchPanel({
    control: grid,
    onChange(change) {
      const isRedefined = change === PanelChange.TRACKS;
      if (isRedefined) {
        added.fill(0);
      } else {
        watchChildren();
      }

      queue();
    }
  });
  watchChildren();
  queue();

  return () => {
    stopWatching();
    unwatchChildren();
  };
}
