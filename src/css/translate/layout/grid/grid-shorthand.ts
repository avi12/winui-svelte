import { splitSlash, splitWords } from "#src/css/parse/math/values.js";
import { TrackToken, trackTokens } from "./track-list.ts";
import type { Token } from "./track-list.ts";

/** The longhands `grid-template` and `grid` stand for. */
export const GridProperty = {
  ROWS: "grid-template-rows",
  COLUMNS: "grid-template-columns",
  AREAS: "grid-template-areas",
  FLOW: "grid-auto-flow",
  AUTO_ROWS: "grid-auto-rows",
  AUTO_COLUMNS: "grid-auto-columns"
} as const;

/** One of the longhands in `GridProperty`. */
export type GridProperty = (typeof GridProperty)[keyof typeof GridProperty];

/** A longhand with its value. */
export type GridLonghand = readonly [GridProperty, string];

const NONE = "none";
const AUTO = "auto";
const AUTO_FLOW = "auto-flow";
const DENSE = "dense";
const ROW = "row";
const COLUMN = "column";
const PAIR = 2;

function namesText(token: Token) {
  return `[${token.text}]`;
}

// `[top] "a a" 40px [bottom] "b c"`: a row for each string, `auto` when it has no size of its own.
function rowsOfAreas(tokens: readonly Token[]) {
  const rows: string[] = [];
  const areas: string[] = [];
  let isSizeMissing = false;
  for (const token of tokens) {
    const isAreas = token.kind === TrackToken.AREAS;
    if (isAreas) {
      rows.push(...isSizeMissing ? [AUTO] : []);
      areas.push(`"${token.text}"`);
      isSizeMissing = true;
    } else if (token.kind === TrackToken.SIZE) {
      rows.push(token.text);
      isSizeMissing = false;
    } else {
      rows.push(...isSizeMissing ? [AUTO, namesText(token)] : [namesText(token)]);
      isSizeMissing = false;
    }
  }

  return {
    rows: [...rows, ...isSizeMissing ? [AUTO] : []].join(" "),
    areas: areas.join(" ")
  };
}

/** `grid-template`: the rows and columns, and the areas when it names any; null for a value that is none. */
export function gridTemplateLonghands(value: string) {
  const [rows = "", columns, ...rest] = splitSlash(value);
  const isNone = value.trim().toLowerCase() === NONE;
  if (isNone) {
    return [[GridProperty.ROWS, NONE], [GridProperty.COLUMNS, NONE], [GridProperty.AREAS, NONE]] satisfies GridLonghand[];
  }

  const tokens = trackTokens(rows);
  const hasAreas = tokens.some(({ kind }) => kind === TrackToken.AREAS);
  const isUnreadable = rest.length > 0 || rows === "" || columns === "" || (columns === undefined && !hasAreas);
  if (isUnreadable) {
    return null;
  }

  const named = rowsOfAreas(tokens);
  return [
    [GridProperty.ROWS, hasAreas ? named.rows : rows],
    [GridProperty.COLUMNS, columns ?? NONE],
    [GridProperty.AREAS, hasAreas ? named.areas : NONE]
  ] satisfies GridLonghand[];
}

// `auto-flow dense 40px`: the rest of that side, or null when it does not start an automatic flow.
function flowOf(side: string) {
  const words = splitWords(side.toLowerCase());
  const isFlow = words.includes(AUTO_FLOW);
  return isFlow ? {
    isDense: words.includes(DENSE),
    tracks: words.filter(word => word !== AUTO_FLOW && word !== DENSE).join(" ")
  } : null;
}

/** `grid`: a template, or one axis of it with the automatic flow of the other; null for a value that is none. */
export function gridLonghands(value: string) {
  const sides = splitSlash(value);
  const [rows = "", columns = ""] = sides;
  const rowFlow = flowOf(rows);
  const columnFlow = flowOf(columns);
  const isPair = sides.length === PAIR;
  const isRowFlow = rowFlow !== null && columnFlow === null && isPair;
  if (isRowFlow) {
    return [
      [GridProperty.ROWS, NONE],
      [GridProperty.COLUMNS, columns],
      [GridProperty.AREAS, NONE],
      [GridProperty.FLOW, rowFlow.isDense ? `${ROW} ${DENSE}` : ROW],
      [GridProperty.AUTO_ROWS, rowFlow.tracks || AUTO]
    ] satisfies GridLonghand[];
  }

  const isColumnFlow = columnFlow !== null && rowFlow === null && isPair;
  if (isColumnFlow) {
    return [
      [GridProperty.ROWS, rows],
      [GridProperty.COLUMNS, NONE],
      [GridProperty.AREAS, NONE],
      [GridProperty.FLOW, columnFlow.isDense ? `${COLUMN} ${DENSE}` : COLUMN],
      [GridProperty.AUTO_COLUMNS, columnFlow.tracks || AUTO]
    ] satisfies GridLonghand[];
  }

  return gridTemplateLonghands(value);
}
