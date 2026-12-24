import { DISTRIBUTIONS, NO_DISTRIBUTION, NO_SPACE } from "#src/css/relational/containers/container-alignment.js";
import type { Entry, Run } from "#src/css/relational/containers/container-run.js";
import { fail } from "#src/css/relational/containers/container-run.js";
import type { TemplateElement } from "#src/css/relational/selectors/template-elements.js";
import type { Cell } from "#src/css/translate/layout/grid/grid-flow.js";
import { AUTO_LINE, GridLineError, LineKind, resolvePlacement } from "#src/css/translate/layout/grid/grid-lines.js";
import type { GridLine, Placement } from "#src/css/translate/layout/grid/grid-lines.js";
import { hasAutoRepeat } from "#src/css/translate/layout/grid/grid-flow-properties.js";
import { GridProperty } from "#src/css/translate/layout/grid/grid-shorthand.js";
import type { TrackList } from "#src/css/translate/layout/grid/track-list.js";
import type { Declaration } from "#src/css/translate/types.js";
import { foldPlacement, PlaceSide } from "./grid-placement.ts";
import type { PlaceFacts } from "./grid-placement.ts";
import type { GridAxis } from "./grid-spacing.ts";
import { areasOf, explicitTracks, TemplateError } from "./grid-template-facts.ts";
import type { TemplateEntries } from "./grid-template-facts.ts";

/** A child of a grid, with what its rules say. */
export interface Child {
  readonly element: TemplateElement;
  readonly declarations: readonly Declaration[];
}

const NO_TRACKS = 1;
// More tracks than any grid has: the window ends the span at the last of the ones that fit
const TO_THE_END: GridLine = {
  kind: LineKind.SPAN,
  count: 1000,
  name: null
};

function isLastLine(line: GridLine | undefined) {
  return line?.kind === LineKind.LINE && line.name === null && line.count === -1;
}

/** Each explicit line and area of a grid, with the names CSS gives the lines around an area. */
export function explicitGrid(entries: TemplateEntries) {
  const { areas, rowCount, columnCount } = areasOf(entries);
  const listed = [...areas];
  return {
    rows: explicitTracks({
      entries,
      property: GridProperty.ROWS,
      count: rowCount,
      edges: listed.flatMap(([name, { rowStart, rowEnd }]) => [[rowStart, `${name}-start`], [rowEnd, `${name}-end`]] as const)
    }),
    columns: explicitTracks({
      entries,
      property: GridProperty.COLUMNS,
      count: columnCount,
      edges: listed.flatMap(([name, { columnStart, columnEnd }]) => [[columnStart, `${name}-start`], [columnEnd, `${name}-end`]] as const)
    })
  };
}

function placeOf({ facts, startSide, endSide, tracks, what }: {
  facts: PlaceFacts;
  startSide: PlaceSide;
  endSide: PlaceSide;
  tracks: TrackList;
  what: string;
}) {
  const start = facts.get(startSide);
  const written = facts.get(endSide);
  const isLast = tracks.sizes.some(hasAutoRepeat) && isLastLine(written?.line);
  const end = isLast && written !== undefined ? {
    ...written,
    line: TO_THE_END
  } : written;
  try {
    return resolvePlacement({
      start: start?.line ?? AUTO_LINE,
      end: end?.line ?? AUTO_LINE,
      names: tracks.names,
      what
    });
  } catch (error) {
    const isStartNamed = start !== undefined && start.line.kind !== LineKind.AUTO;
    const declaration = isStartNamed ? start.declaration : end?.declaration;
    const isLineError = error instanceof GridLineError && declaration !== undefined;
    if (!isLineError) {
      throw error;
    }

    throw new TemplateError({
      declaration,
      message: `${declaration.property}: "${declaration.value}": ${error.message}`
    });
  }
}

/** Where a child's rules put it, null on an axis they leave open. */
export function cellOf({ child, grid }: {
  child: Child;
  grid: ReturnType<typeof explicitGrid>;
}) {
  const facts = foldPlacement(child.declarations);
  return {
    row: placeOf({
      facts,
      startSide: PlaceSide.ROW_START,
      endSide: PlaceSide.ROW_END,
      tracks: grid.rows,
      what: "grid's rows"
    }),
    column: placeOf({
      facts,
      startSide: PlaceSide.COLUMN_START,
      endSide: PlaceSide.COLUMN_END,
      tracks: grid.columns,
      what: "grid's columns"
    })
  } satisfies Cell;
}

/** A WinUI child with no place is in the first cell; so is one here, unless the grid places its children itself. */
export function firstCell(placement: Placement) {
  return {
    start: placement.start ?? 1,
    span: placement.span
  };
}

/** The tracks an axis needs: the ones it lists, then the ones its children go past them. */
export function sizesFor({ tracks, places, auto }: {
  tracks: TrackList;
  places: GridAxis["places"];
  auto: readonly string[] | null;
}) {
  const count = Math.max(0, ...places.map(({ start, span }) => start + span - 1));
  const missing = count - tracks.sizes.length;
  const isOneOfNone = tracks.sizes.length === 0 && count <= NO_TRACKS && auto === null;
  const isEnough = missing <= 0 || isOneOfNone;
  return isEnough ? tracks.sizes : [
    ...tracks.sizes,
    ...Array.from({ length: missing }, (_unused, i) => auto?.[i % auto.length] ?? "auto")
  ];
}

/** The space `justify-content` or `align-content` puts around the tracks. */
export function distributionOf({ run, entry }: {
  run: Run;
  entry: Entry | undefined;
}) {
  const isUnwritten = entry === undefined || NO_DISTRIBUTION.has(entry.value);
  if (isUnwritten) {
    return NO_SPACE;
  }

  const distribution = DISTRIBUTIONS.get(entry.value);
  if (distribution === undefined) {
    fail({
      run,
      declaration: entry.declaration,
      message: `${entry.declaration.property}: ${entry.value} has no WinUI meaning (start, end, center, space-between, space-around or space-evenly)`
    });
  }

  return distribution ?? NO_SPACE;
}
