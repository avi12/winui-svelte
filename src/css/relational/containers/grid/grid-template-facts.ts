import type { Declaration } from "#src/css/translate/types.js";
import { gridLonghands, GridProperty, gridTemplateLonghands } from "#src/css/translate/layout/grid/grid-shorthand.js";
import { parseTrackList, TrackToken, trackTokens } from "#src/css/translate/layout/grid/track-list.js";
import type { TrackList } from "#src/css/translate/layout/grid/track-list.js";
import { hasAutoRepeat } from "#src/css/translate/layout/grid/grid-flow-properties.js";
import type { GridFlow } from "#src/css/translate/layout/grid/grid-flow.js";
import { splitWords } from "#src/css/parse/math/values.js";

/** `grid-template` and `grid`, which set several of the longhands. */
const SHORTHANDS = new Map([
  ["grid-template", gridTemplateLonghands],
  ["grid", gridLonghands]
]);
const LONGHANDS: readonly string[] = Object.values(GridProperty);
const FLOW_WORDS: ReadonlySet<string> = new Set(["row", "column", "dense"]);
const NONE = "none";
const AUTO = "auto";
const EMPTY_CELL = /^\.+$/u;

/** The properties of a grid that are resolved against its children. */
export const TEMPLATE_MEMBERS: readonly string[] = [...LONGHANDS, ...SHORTHANDS.keys()];

/** A longhand's value, with the declaration it came from. */
export interface TemplateEntry {
  readonly value: string;
  readonly declaration: Declaration;
}

/** What a grid's rules say about its tracks, as the cascade leaves them. */
export type TemplateEntries = ReadonlyMap<string, TemplateEntry>;

/** A value of a grid property nobody can read: the declaration and what it should be. */
export class TemplateError extends Error {
  override name = "TemplateError";
  readonly declaration: Declaration;

  constructor({ declaration, message }: {
    declaration: Declaration;
    message: string;
  }) {
    super(message);
    this.declaration = declaration;
  }
}

/** The grid longhands among `declarations`, the last one of each winning. */
export function foldTemplate(declarations: readonly Declaration[]) {
  const entries = new Map<string, TemplateEntry>();
  for (const declaration of declarations) {
    const { property, value } = declaration;
    const expand = SHORTHANDS.get(property);
    const longhands = expand === undefined ? [[property, value] as const] : expand(value);
    if (longhands === null) {
      throw new TemplateError({
        declaration,
        message: `${property}: expected rows / columns (with auto-flow on one side for grid, or a string for each row), found "${value}"`
      });
    }

    for (const [name, text] of longhands) {
      const isGrid = LONGHANDS.includes(name);
      if (isGrid) {
        entries.set(name, {
          value: text.trim(),
          declaration
        });
      }
    }
  }

  return entries;
}

function isWritten({ entries, property }: {
  entries: TemplateEntries;
  property: string;
}) {
  const value = entries.get(property)?.value.toLowerCase() ?? NONE;
  return value !== NONE;
}

/** Whether the grid has as many tracks as fit, which only the window knows. */
export function isFitted(entries: TemplateEntries) {
  return [GridProperty.ROWS, GridProperty.COLUMNS].some(property => hasAutoRepeat(entries.get(property)?.value ?? ""));
}

/** Whether the grid places its children itself: it says how (`grid-auto-flow`), or how big the tracks it adds are. */
export function hasFlow(entries: TemplateEntries) {
  return isFitted(entries) || [GridProperty.FLOW, GridProperty.AUTO_ROWS, GridProperty.AUTO_COLUMNS].some(property => entries.has(property));
}

/** Whether the grid names its lines or its areas, which WinUI cannot: they have to be numbers by the time it runs. */
export function hasNames(entries: TemplateEntries) {
  const hasLineNames = [GridProperty.ROWS, GridProperty.COLUMNS].some(property => (
    trackTokens(entries.get(property)?.value ?? "").some(({ kind }) => kind === TrackToken.NAMES)
  ));
  return hasLineNames || isWritten({
    entries,
    property: GridProperty.AREAS
  });
}

/** `grid-auto-flow` as the way the children fill the grid: rows, unless it says otherwise. */
export function flowOf(entries: TemplateEntries) {
  const entry = entries.get(GridProperty.FLOW);
  const words = splitWords(entry?.value.toLowerCase() ?? "");
  const isKnown = words.every(word => FLOW_WORDS.has(word));
  const isUnreadable = entry !== undefined && !isKnown;
  if (isUnreadable) {
    throw new TemplateError({
      declaration: entry.declaration,
      message: `grid-auto-flow: expected row, column, dense, or one of the first two with dense, found "${entry.value}"`
    });
  }

  return {
    isColumn: words.includes("column"),
    isDense: words.includes("dense")
  } satisfies GridFlow;
}

/** The sizes of the tracks a grid adds when its children need more than it lists, repeated in turn. */
export function autoSizes({ entries, property }: {
  entries: TemplateEntries;
  property: typeof GridProperty.AUTO_ROWS | typeof GridProperty.AUTO_COLUMNS;
}) {
  const { sizes } = parseTrackList(entries.get(property)?.value ?? AUTO);
  return sizes.length === 0 ? [AUTO] : sizes;
}

// The rows of cells the strings write, or null when they are not a rectangle.
function cellRows(value: string) {
  const rows = trackTokens(value).filter(({ kind }) => kind === TrackToken.AREAS).map(({ text }) => splitWords(text));
  const [first] = rows;
  const isEven = first !== undefined && first.length > 0 && rows.every(row => row.length === first.length);
  return isEven ? rows : null;
}

/** One area: the lines around it, 1-based. */
interface Area {
  readonly rowStart: number;
  readonly rowEnd: number;
  readonly columnStart: number;
  readonly columnEnd: number;
}

function areaOf({ rows, name }: {
  rows: readonly (readonly string[])[];
  name: string;
}) {
  const cells = rows.flatMap((row, iRow) => row.flatMap((cell, iColumn) => cell === name ? [{
    iRow,
    iColumn
  }] : []));
  const rowIndexes = cells.map(({ iRow }) => iRow);
  const columnIndexes = cells.map(({ iColumn }) => iColumn);
  const area = {
    rowStart: Math.min(...rowIndexes) + 1,
    rowEnd: Math.max(...rowIndexes) + 2,
    columnStart: Math.min(...columnIndexes) + 1,
    columnEnd: Math.max(...columnIndexes) + 2
  } satisfies Area;
  const size = (area.rowEnd - area.rowStart) * (area.columnEnd - area.columnStart);
  return size === cells.length ? area : null;
}

/** The areas of `grid-template-areas` by name, and how many rows and columns the strings write. */
export function areasOf(entries: TemplateEntries) {
  const entry = entries.get(GridProperty.AREAS);
  const areas = new Map<string, Area>();
  const isAbsent = entry === undefined || entry.value.toLowerCase() === NONE;
  if (isAbsent) {
    return {
      areas,
      rowCount: 0,
      columnCount: 0
    };
  }

  const { declaration } = entry;
  const rows = cellRows(entry.value);
  if (rows === null) {
    throw new TemplateError({
      declaration,
      message: "grid-template-areas: expected one string for each row, each with the same number of names (a . for an empty cell)"
    });
  }

  const names = new Set(rows.flat().filter(name => !EMPTY_CELL.test(name)));
  for (const name of names) {
    const area = areaOf({
      rows,
      name
    });
    if (area === null) {
      throw new TemplateError({
        declaration,
        message: `grid-template-areas: the cells named ${name} are not one rectangle`
      });
    }

    areas.set(name, area);
  }

  return {
    areas,
    rowCount: rows.length,
    columnCount: rows[0]?.length ?? 0
  };
}

/** One axis of a grid: the tracks it lists, `auto` for the ones only its areas make, with the names of every line. */
export function explicitTracks({ entries, property, count, edges }: {
  entries: TemplateEntries;
  property: typeof GridProperty.ROWS | typeof GridProperty.COLUMNS;
  /** How many tracks the areas need. */
  count: number;
  /** The names the areas give the lines, by line. */
  edges: readonly (readonly [number, string])[];
}) {
  const list = parseTrackList(entries.get(property)?.value ?? NONE);
  const missing = Math.max(0, count - list.sizes.length);
  const names = [...list.names.map(line => [...line]), ...Array.from({ length: missing }, () => new Array<string>())];
  for (const [line, name] of edges) {
    names[line - 1]?.push(name);
  }

  return {
    sizes: [...list.sizes, ...Array.from({ length: missing }, () => AUTO)],
    names
  } satisfies TrackList;
}
