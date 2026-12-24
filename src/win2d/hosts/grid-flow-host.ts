import { flowChildren } from "#src/css/translate/layout/grid/grid-flow-lifecycle.js";
import type { FlowSurface } from "#src/css/translate/layout/grid/grid-flow-lifecycle.js";
import type { GridFlowHost } from "#src/css/translate/layout/grid/grid-flow-properties.js";
import { isFrameworkElement } from "#src/win2d/element/element-guard.js";
import { keepElementPinned } from "#src/win2d/element/pinned-element.js";
import { identityOf } from "#src/winrt/native-identity.js";
import { projectAs, releaseProjected } from "#winui/lifetime";
import { Grid } from "#winui/microsoft/ui/xaml/controls/Grid";
import type { UIElementCollection } from "#winui/microsoft/ui/xaml/controls/UIElementCollection";
import { FrameworkElement } from "#winui/microsoft/ui/xaml/FrameworkElement";

// What `grid-auto-flow` means in a window: after each layout the children are
// read, and the ones their rules leave to the flow get a Grid.Row and a
// Grid.Column of their own.

// The axes each child's rules place it on, by the identity of its control.
const placedAxes = new Map<unknown, {
  readonly hasRow: boolean;
  readonly hasColumn: boolean;
}>();

// The room for the tracks. Ones that no longer fit stretch the panel's actual size past it, and only
// then is the desired size, which the layout cuts to the room, less than the tracks need.
function roomOf({ actual, desired, chrome, needed }: {
  actual: number;
  desired: number;
  chrome: number;
  needed: number;
}) {
  const isOverfull = desired < needed + chrome;
  return (isOverfull ? desired : actual) - chrome;
}

function surfaceOf({ panel, isColumn, collection, setTracks }: {
  panel: Grid;
  isColumn: boolean;
  collection: UIElementCollection;
  setTracks: Parameters<GridFlowHost["flow"]>[0]["setTracks"];
}) {
  return {
    children: () => Array.from({ length: collection.size }, (_unused, i) => projectAs(collection.getAt(i), FrameworkElement)),
    identityOf,
    cellOf(child) {
      const { hasRow = false, hasColumn = false } = placedAxes.get(identityOf(child)) ?? {};
      return {
        row: {
          start: hasRow ? Grid.getRow(child) + 1 : null,
          span: Grid.getRowSpan(child)
        },
        column: {
          start: hasColumn ? Grid.getColumn(child) + 1 : null,
          span: Grid.getColumnSpan(child)
        }
      };
    },
    place({ child, cell }) {
      const { hasRow = false, hasColumn = false } = placedAxes.get(identityOf(child)) ?? {};
      if (!hasRow) {
        Grid.setRow(child, cell.row.start - 1);
      }

      if (!hasColumn) {
        Grid.setColumn(child, cell.column.start - 1);
      }
    },
    clear(child) {
      child.clearValue(Grid.rowProperty);
      child.clearValue(Grid.columnProperty);
    },
    setTracks: ({ target, lengths }) => setTracks({
      target,
      lengths: lengths.join(",")
    }),
    room(needed) {
      const { padding, borderThickness, margin, desiredSize } = panel;
      return isColumn ? {
        available: roomOf({
          actual: panel.actualHeight,
          desired: desiredSize.height - margin.top - margin.bottom,
          chrome: padding.top + padding.bottom + borderThickness.top + borderThickness.bottom,
          needed
        }),
        gap: panel.rowSpacing
      } : {
        available: roomOf({
          actual: panel.actualWidth,
          desired: desiredSize.width - margin.left - margin.right,
          chrome: padding.left + padding.right + borderThickness.left + borderThickness.right,
          needed
        }),
        gap: panel.columnSpacing
      };
    },
    release: child => releaseProjected(child)
  } satisfies FlowSurface<FrameworkElement>;
}

/** What the CSS runtime fills a flowing grid with in a window. */
export const nativeGridFlowHost = {
  flow({ control, grid, setTracks }) {
    if (!isFrameworkElement(control)) {
      throw new TypeError("grid-auto-flow applies to a <grid>");
    }

    return keepElementPinned({
      control,
      attach() {
        const panel = projectAs(control, Grid);
        const collection = panel.children;
        const flowing = flowChildren({
          grid,
          surface: surfaceOf({
            panel,
            isColumn: grid.isColumn,
            collection,
            setTracks
          })
        });
        flowing.refresh();
        return {
          refresh: flowing.refresh,
          release() {
            flowing.release();
            releaseProjected(collection);
            releaseProjected(panel);
          }
        };
      }
    });
  },
  place({ control, hasRow, hasColumn }) {
    const identity = identityOf(control);
    placedAxes.set(identity, {
      hasRow,
      hasColumn
    });
    return () => {
      placedAxes.delete(identity);
    };
  }
} satisfies GridFlowHost;
