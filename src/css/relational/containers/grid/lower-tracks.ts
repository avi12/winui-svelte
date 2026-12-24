import type { Folded } from "#src/css/relational/containers/container-alignment.js";
import { NO_DISTRIBUTION, NO_SPACE } from "#src/css/relational/containers/container-alignment.js";
import type { Run } from "#src/css/relational/containers/container-run.js";
import { addLine, fail, failElement, take } from "#src/css/relational/containers/container-run.js";
import type { TemplateElement } from "#src/css/relational/selectors/template-elements.js";
import { placeChildren } from "#src/css/translate/layout/grid/grid-flow.js";
import type { Cell } from "#src/css/translate/layout/grid/grid-flow.js";
import { GridProperty } from "#src/css/translate/layout/grid/grid-shorthand.js";
import type { Declaration } from "#src/css/translate/types.js";
import { cellOf, distributionOf, explicitGrid, firstCell, sizesFor } from "./grid-cells.ts";
import type { Child } from "./grid-cells.ts";
import { writeGrid } from "./grid-output.ts";
import { isNamedPlace, PLACEMENT_MEMBERS } from "./grid-placement.ts";
import { isFilled, spaced } from "./grid-spacing.ts";
import type { GridAxis } from "./grid-spacing.ts";
import {
  autoSizes,
  flowOf,
  foldTemplate,
  hasFlow,
  hasNames,
  isFitted,
  TEMPLATE_MEMBERS,
  TemplateError
} from "./grid-template-facts.ts";
import type { TemplateEntries } from "./grid-template-facts.ts";

/** A `<grid>` whose rules may need its children to be read. */
export interface GridLowering {
  run: Run;
  container: TemplateElement;
  folded: Folded;
  declarations: readonly Declaration[];
  declarationsOf(element: TemplateElement): readonly Declaration[];
}

function takeAll({ run, element, declarations, members }: {
  run: Run;
  element: TemplateElement;
  declarations: readonly Declaration[];
  members: readonly string[];
}) {
  for (const declaration of declarations.filter(({ property }) => members.includes(property))) {
    take({
      run,
      declaration,
      element
    });
  }
}

interface Resolution {
  run: Run;
  container: TemplateElement;
  children: readonly Child[];
  entries: TemplateEntries;
  grid: ReturnType<typeof explicitGrid>;
}

// What the window's flow starts from: the tracks and places without a name, and how the grid fills.
function leaveFlow({ run, container, children, grid, cells, entries }: Resolution & {
  cells: readonly Cell[];
}) {
  writeGrid({
    run,
    container,
    children: children.map(({ element }) => element),
    rows: {
      sizes: grid.rows.sizes,
      places: cells.map(({ row }) => row)
    },
    columns: {
      sizes: grid.columns.sizes,
      places: cells.map(({ column }) => column)
    },
    isFlowing: true
  });
  for (const property of [GridProperty.FLOW, GridProperty.AUTO_ROWS, GridProperty.AUTO_COLUMNS]) {
    const entry = entries.get(property);
    const isWritten = entry !== undefined;
    if (isWritten) {
      addLine({
        run,
        element: container,
        line: `${property}: ${entry.value}`
      });
    }
  }
}

// Every child has its cell: the tracks they need, with the space around them.
function writePlaced({ run, container, children, folded, entries, grid, placed }: Resolution & {
  folded: Folded;
  placed: readonly Cell<number>[];
}) {
  const axes = [
    {
      tracks: grid.rows,
      places: placed.map(({ row }) => row),
      auto: GridProperty.AUTO_ROWS,
      entry: folded.alignContent
    },
    {
      tracks: grid.columns,
      places: placed.map(({ column }) => column),
      auto: GridProperty.AUTO_COLUMNS,
      entry: folded.justifyContent
    }
  ] as const;
  const [rows, columns] = axes.map(({ tracks, places, auto, entry }) => {
    const axis = {
      places,
      sizes: sizesFor({
        tracks,
        places,
        auto: entries.has(auto) ? autoSizes({
          entries,
          property: auto
        }) : null
      })
    } satisfies GridAxis;
    const distribution = distributionOf({
      run,
      entry
    });
    const hasSpace = distribution !== NO_SPACE && !isFilled(axis.sizes);
    return hasSpace ? spaced({
      axis,
      distribution
    }) : axis;
  });
  const isResolved = rows !== undefined && columns !== undefined;
  if (isResolved) {
    writeGrid({
      run,
      container,
      children: children.map(({ element }) => element),
      rows,
      columns,
      isFlowing: false
    });
  }
}

function resolveGrid({ run, container, folded, declarations, children, entries }: GridLowering & {
  children: readonly Child[];
  entries: TemplateEntries;
}) {
  const grid = explicitGrid(entries);
  const isFlowing = hasFlow(entries);
  const isLeftToWindow = isFlowing && !isCounted({
    container,
    entries
  });
  const flow = flowOf(entries);
  const cells = children.map(child => cellOf({
    child,
    grid
  }));
  if (isLeftToWindow) {
    leaveFlow({
      run,
      container,
      children,
      grid,
      cells,
      entries
    });
  } else {
    writePlaced({
      run,
      container,
      children,
      folded,
      entries,
      grid,
      placed: isFlowing ? placeChildren({
        children: cells,
        flow,
        tracks: (flow.isColumn ? grid.rows : grid.columns).sizes.length
      }) : cells.map(({ row, column }) => ({
        row: firstCell(row),
        column: firstCell(column)
      }))
    });
  }

  takeAll({
    run,
    element: container,
    declarations,
    members: TEMPLATE_MEMBERS
  });
  for (const child of children) {
    takeAll({
      run,
      element: child.element,
      declarations: child.declarations,
      members: PLACEMENT_MEMBERS
    });
  }
}

// Whether something of the grid has to be resolved here: a flow of children the build cannot count is the window's.
function needsResolution({ container, entries, folded, children }: {
  container: TemplateElement;
  entries: TemplateEntries;
  folded: Folded;
  children: readonly Child[];
}) {
  const isNamed = children.some(({ declarations }) => declarations.some(declaration => (
    PLACEMENT_MEMBERS.includes(declaration.property) && isNamedPlace(declaration)
  )));
  return hasSpacing(folded) || isNamed || (hasFlow(entries) && isCounted({
    container,
    entries
  })) || hasNames(entries);
}

// Whether the build knows every child and every track: only then does it know what the flow makes of them.
function isCounted({ container, entries }: {
  container: TemplateElement;
  entries: TemplateEntries;
}) {
  return container.childLevel.isStatic && !isFitted(entries);
}

function hasSpacing(folded: Folded) {
  return [folded.alignContent, folded.justifyContent].some(entry => entry !== undefined && !NO_DISTRIBUTION.has(entry.value));
}

// The space around the tracks moves every child, so each must be there to be given its new place.
function hiddenProblem({ container, entries, folded }: {
  container: TemplateElement;
  entries: TemplateEntries;
  folded: Folded;
}) {
  const isSpaced = hasSpacing(folded);
  const isFlowMoved = isSpaced && hasFlow(entries) && !isCounted({
    container,
    entries
  });
  if (isFlowMoved) {
    return "<element> places its children as they come (grid-auto-flow with an {#each}, an {#if} or a component), so justify-content and align-content cannot move them; write 1fr tracks around the content";
  }

  const { childLevel } = container;
  const isRenderHidden = isSpaced && childLevel.hasOpaque && childLevel.items.includes(null) && !childLevel.hasBlock;
  return isRenderHidden ? "<element> holds a snippet render, which cannot be moved past the space justify-content and align-content make; write 1fr tracks around the content" : null;
}

/**
 * Resolves a grid against the children the markup gives it: `grid-template-areas`,
 * named lines and lines counted from the end become numbers, `grid-auto-flow`
 * places the children that have no place and lists the tracks they need, and
 * `justify-content` and `align-content` become tracks around the ones there are.
 * A grid that asks for none of those stays as it is written.
 */
export function lowerGridTracks(input: GridLowering) {
  const { run, container, folded, declarations, declarationsOf } = input;
  const children = run.context.elements.filter(candidate => candidate.parent === container).map(element => ({
    element,
    declarations: declarationsOf(element)
  } satisfies Child));
  try {
    const entries = foldTemplate(declarations);
    const isPlain = !needsResolution({
      container,
      entries,
      folded,
      children
    });
    if (isPlain) {
      return;
    }

    const problem = hiddenProblem({
      container,
      entries,
      folded
    });
    if (problem !== null) {
      failElement({
        run,
        element: container,
        message: problem
      });
      return;
    }

    resolveGrid({
      ...input,
      children,
      entries
    });
  } catch (error) {
    if (!(error instanceof TemplateError)) {
      throw error;
    }

    fail({
      run,
      declaration: error.declaration,
      message: error.message
    });
  }
}
