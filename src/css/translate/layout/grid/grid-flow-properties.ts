import { splitWords } from "#src/css/parse/math/values.js";
import { ElementType, OUTPUT_WRITE } from "#src/css/translate/engine/property-kit.js";
import type { GroupInput, Output, PropertyGroup, WriteSeam } from "#src/css/translate/engine/property-kit.js";
import { gridTemplate, trackLengths } from "#src/css/translate/layout/grid-properties.js";
import type { Rule } from "#src/css/translate/types.js";
import type { GridFlow } from "./grid-flow.ts";
import { trackPixels } from "./auto-repeat.ts";
import { GridProperty } from "./grid-shorthand.ts";

// `grid-auto-flow` for a grid whose children the build cannot count (an
// {#each}, a component, a rule in an @media): the window places them. Where
// the markup shows every child, the build has placed them already and none of
// this is in the window.

const FLOW_TARGET = "grid-flow";
const PLACE_TARGET = "grid-place";
const FLOW_MEMBERS: readonly string[] = [GridProperty.FLOW, GridProperty.AUTO_ROWS, GridProperty.AUTO_COLUMNS];
const TEMPLATES: readonly string[] = [GridProperty.COLUMNS, GridProperty.ROWS];
const START_MEMBERS = ["grid-row-start", "grid-column-start"] as const;
const WORDS: ReadonlySet<string> = new Set(["row", "column", "dense"]);
const LINE = /^\d+$/u;
const SEPARATOR = "|";
const TRACK_SEPARATOR = ",";
const AUTO_TRACK = "Auto";
const YES = "1";

/** The tracks of a `repeat(auto-fill, ...)`: as many as fit, between the ones that are always there. */
export interface AutoRepeat {
  /** Whether the tracks no child is in go away (`auto-fit`). */
  readonly isFit: boolean;
  readonly pattern: readonly string[];
  readonly after: readonly string[];
}

/** How a window fills a grid, in WinUI's own spelling of the tracks. */
export interface FlowingGrid extends GridFlow {
  /** The tracks along the flow the grid lists, and the ones it repeats for the children past them. */
  readonly listed: readonly string[];
  readonly added: readonly string[];
  /** The tracks across the flow; the ones before `repeat` when there is one. */
  readonly across: readonly string[];
  readonly repeat: AutoRepeat | null;
}

/** What a window does for a flowing grid: the seam of the write handlers, so they run under `node --test`. */
export interface GridFlowHost {
  /** Places the children of the control as they come and go. */
  flow(input: {
    control: object;
    grid: FlowingGrid;
    setTracks: (input: {
      target: "columns" | "rows";
      lengths: string;
    }) => void;
  }): () => void;
  /** Remembers the axes a rule places the control on, so the flow leaves them alone. */
  place(input: {
    control: object;
    hasRow: boolean;
    hasColumn: boolean;
  }): () => void;
}

function tracksOf(text: string) {
  return text === "" ? [] : text.split(TRACK_SEPARATOR);
}

function writeGrid({ isColumn, isDense, listed, added, across, repeat }: FlowingGrid) {
  const lists = [listed, added, across, ...repeat === null ? [] : [repeat.pattern, repeat.after]].map(list => list.join(TRACK_SEPARATOR));
  const flags = [isColumn, isDense, repeat?.isFit === true].map(isSet => isSet ? YES : "");
  return [...flags, ...lists].join(SEPARATOR);
}

function readGrid(text: string) {
  const [column = "", dense = "", fit = "", listed = "", added = "", across = "", pattern, after = ""] = text.split(SEPARATOR);
  return {
    isColumn: column === YES,
    isDense: dense === YES,
    listed: tracksOf(listed),
    added: tracksOf(added),
    across: tracksOf(across),
    repeat: pattern === undefined ? null : {
      isFit: fit === YES,
      pattern: tracksOf(pattern),
      after: tracksOf(after)
    }
  } satisfies FlowingGrid;
}

// The tracks of one property as WinUI spells them, none for one nobody wrote.
function lengthsOf({ input, target, member }: {
  input: GroupInput;
  target: "columns" | "rows";
  member: string;
}) {
  const isWritten = input.readers.has(member);
  const [output] = isWritten ? gridTemplate({
    target,
    member
  }).lower(input) : [];
  return tracksOf(output?.value ?? "");
}

const AUTO_REPEAT = /^repeat\(\s*(auto-fill|auto-fit)\s*,(.*)\)$/isu;

/** Whether a track list repeats some tracks as often as they fit. */
export function hasAutoRepeat(value: string) {
  return splitWords(value).some(word => AUTO_REPEAT.test(word));
}

// The tracks across the flow: a list, or one around a repeat(auto-fill) or repeat(auto-fit).
function acrossOf({ input, target, member }: {
  input: GroupInput;
  target: "columns" | "rows";
  member: string;
}) {
  const reader = input.readers.get(member);
  const words = splitWords(reader?.declaration.value ?? "");
  const iRepeat = words.findIndex(word => AUTO_REPEAT.test(word));
  const isListed = reader === undefined || iRepeat === -1;
  if (isListed) {
    return {
      across: lengthsOf({
        input,
        target,
        member
      }),
      repeat: null
    };
  }

  const [, kind = "", tracks = ""] = AUTO_REPEAT.exec(words[iRepeat] ?? "") ?? [];
  const [across, pattern, after] = [words.slice(0, iRepeat).join(" "), tracks, words.slice(iRepeat + 1).join(" ")].map(text => trackLengths({
    text,
    reader,
    explain: input.options.explainGridTrack
  }) ?? []);
  const isSized = [...across ?? [], ...pattern ?? [], ...after ?? []].every(length => trackPixels(length) !== null);
  if (!isSized && !reader.hasFailed) {
    reader.error(`${member}: repeat(${kind}) counts the tracks that fit, so each track needs a size in px (120px, or minmax(120px, 1fr))`);
  }

  return {
    across: across ?? [],
    repeat: {
      isFit: kind.toLowerCase() === "auto-fit",
      pattern: pattern ?? [],
      after: after ?? []
    } satisfies AutoRepeat
  };
}

function templatesOf(input: GroupInput) {
  return ([["columns", GridProperty.COLUMNS], ["rows", GridProperty.ROWS]] as const).flatMap(([target, member]) => (
    input.readers.has(member) ? gridTemplate({
      target,
      member
    }).lower(input) : []
  ));
}

function lowerFlow(input: GroupInput) {
  const member = FLOW_MEMBERS.find(name => input.readers.has(name)) ?? TEMPLATES.find(name => (
    hasAutoRepeat(input.readers.get(name)?.declaration.value ?? "")
  ));
  const isPlain = member === undefined;
  if (isPlain) {
    return templatesOf(input);
  }

  const { elementType } = input.options;
  const isGrid = elementType === null || elementType === ElementType.GRID;
  if (!isGrid) {
    input.reading(member).error(`${member} has no WinUI meaning on <${elementType}> (only a <grid> lays out in rows and columns)`);
    return [];
  }

  const flowReader = input.readers.get(GridProperty.FLOW);
  const words = splitWords(flowReader?.declaration.value.toLowerCase() ?? "");
  if (!words.every(word => WORDS.has(word))) {
    flowReader?.expected("row, column or dense");
    return [];
  }

  const isColumn = words.includes("column");
  const along = isColumn ? ["columns", GridProperty.COLUMNS, GridProperty.AUTO_COLUMNS] as const : ["rows", GridProperty.ROWS, GridProperty.AUTO_ROWS] as const;
  const across = isColumn ? ["rows", GridProperty.ROWS] as const : ["columns", GridProperty.COLUMNS] as const;
  const [target, listedMember, addedMember] = along;
  const added = lengthsOf({
    input,
    target,
    member: addedMember
  });
  const acrossTracks = acrossOf({
    input,
    target: across[0],
    member: across[1]
  });
  return [
    {
      kind: OUTPUT_WRITE,
      target: FLOW_TARGET,
      value: writeGrid({
        isColumn,
        isDense: words.includes("dense"),
        listed: lengthsOf({
          input,
          target,
          member: listedMember
        }),
        added: added.length === 0 ? [AUTO_TRACK] : added,
        ...acrossTracks
      })
    }
  ] satisfies Output[];
}

function lowerPlace(input: GroupInput) {
  const marks = START_MEMBERS.map(member => LINE.test(input.computed.get(member)?.value.trim() ?? "") ? YES : "");
  return marks.some(mark => mark === YES) ? [{
    kind: OUTPUT_WRITE,
    target: PLACE_TARGET,
    value: marks.join(SEPARATOR)
  } satisfies Output] : [];
}

function applyFlow({ host, control, value, native }: {
  host: GridFlowHost | undefined;
  control: object;
  value: string;
  native: WriteSeam;
}) {
  return host?.flow({
    control,
    grid: readGrid(value),
    setTracks: ({ target, lengths }) => native.setGridDefinitions(control, target, lengths)
  }) ?? null;
}

/** The groups of a grid the window fills, and of the children it leaves where their rules put them. */
export function gridFlowGroups(host?: GridFlowHost) {
  return [
    {
      members: [...FLOW_MEMBERS, GridProperty.COLUMNS, GridProperty.ROWS],
      replaces: [GridProperty.COLUMNS, GridProperty.ROWS],
      lower: lowerFlow,
      writes: {
        [FLOW_TARGET]: ({ control, value, native }) => applyFlow({
          host,
          control,
          value,
          native
        })
      }
    },
    {
      members: [...START_MEMBERS],
      lower: lowerPlace,
      writes: {
        [PLACE_TARGET]({ control, value }) {
          const [row, column] = value.split(SEPARATOR);
          return host?.place({
            control,
            hasRow: row === YES,
            hasColumn: column === YES
          }) ?? null;
        }
      }
    }
  ] satisfies PropertyGroup[];
}

/** Whether a rule leaves placing its grid's children to the window. */
export function usesGridFlow(rule: Rule) {
  return rule.declarations.some(({ property, value }) => (
    FLOW_MEMBERS.includes(property) || (TEMPLATES.includes(property) && hasAutoRepeat(value))
  ));
}
