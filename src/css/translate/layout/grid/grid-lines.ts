import { splitWords } from "#src/css/parse/math/values.js";

/** The forms of a grid line. */
export const LineKind = {
  AUTO: "auto",
  LINE: "line",
  SPAN: "span"
} as const;

/** One side of a placement: `auto`, a line (by number, by name, or the nth of a name) or a span. */
export type GridLine =
  | {
    readonly kind: typeof LineKind.AUTO;
  }
  | {
    readonly kind: typeof LineKind.LINE;
    readonly count: number;
    readonly name: string | null;
  }
  | {
    readonly kind: typeof LineKind.SPAN;
    readonly count: number;
    readonly name: string | null;
  };

/** Where a child is along one axis: its first line (null for the flow to choose) and how many tracks it covers. */
export interface Placement {
  readonly start: number | null;
  readonly span: number;
}

/** A line that cannot be found or read, in words for the author. */
export class GridLineError extends Error {
  override name = "GridLineError";
}

/** A side nobody wrote. */
export const AUTO_LINE: GridLine = { kind: LineKind.AUTO };

const SPAN = "span";
const INTEGER = /^[+-]?\d+$/u;
const NAME = /^-?[_a-z\u0080-\uffff][\w\u0080-\uffff-]*$/iu;
const START_SUFFIX = "-start";
const END_SUFFIX = "-end";
const MAX_WORDS = 3;

/** Reads one side of a placement (`2`, `-1`, `main`, `content 2`, `span 3`, `span main`), or null for anything else. */
export function parseGridLine(value: string) {
  const words = splitWords(value.trim());
  const isAuto = words.length === 1 && words[0]?.toLowerCase() === LineKind.AUTO;
  if (isAuto) {
    return AUTO_LINE;
  }

  const isSpan = words.some(word => word.toLowerCase() === SPAN);
  const rest = words.filter(word => word.toLowerCase() !== SPAN);
  const numbers = rest.filter(word => INTEGER.test(word)).map(Number);
  const names = rest.filter(word => NAME.test(word));
  const isCounted = numbers.length <= 1 && names.length <= 1 && numbers.length + names.length === rest.length;
  const isReadable = isCounted && rest.length > 0 && words.length <= MAX_WORDS && numbers[0] !== 0;
  if (!isReadable) {
    return null;
  }

  const [count = 1] = numbers;
  const isBackwards = isSpan && count < 0;
  return isBackwards ? null : {
    kind: isSpan ? LineKind.SPAN : LineKind.LINE,
    count,
    name: names[0] ?? null
  } satisfies GridLine;
}

/** Whether a side names a line or counts from the end: what only the grid it is in can say. */
export function needsGrid(line: GridLine) {
  const isPlain = line.kind === LineKind.AUTO || (line.name === null && line.count > 0);
  return !isPlain;
}

/** The lines of one axis: the names of each explicit line, of which there is one more than there are tracks. */
export type LineNames = readonly (readonly string[])[];

// The 1-based lines that carry a name.
function linesNamed({ names, name }: {
  names: LineNames;
  name: string;
}) {
  return names.flatMap((list, i) => list.includes(name) ? [i + 1] : []);
}

function lineOf({ line, names, suffix, what }: {
  line: Extract<GridLine, {
    kind: typeof LineKind.LINE;
  }>;
  names: LineNames;
  suffix: string;
  what: string;
}) {
  const { name, count } = line;
  if (name === null) {
    const found = count > 0 ? count : names.length + 1 + count;
    if (found < 1) {
      throw new GridLineError(`the ${what} has ${names.length - 1} explicit tracks, so there is no line ${count}`);
    }

    return found;
  }

  // A name alone is an area's edge first, then a line of that name
  const edges = linesNamed({
    names,
    name: `${name}${suffix}`
  });
  const own = linesNamed({
    names,
    name
  });
  const isEdge = count === 1 && edges.length > 0;
  const candidates = isEdge ? edges : own;
  const found = count > 0 ? candidates[count - 1] : candidates.at(count);
  if (found === undefined) {
    throw new GridLineError(`the ${what} has no ${candidates.length === 0 ? "line or area" : `line ${count}`} named ${name}`);
  }

  return found;
}

// How many tracks a span covers from a known line; a named span ends at that line of the name.
function spanFrom({ span, from, names, step }: {
  span: Extract<GridLine, {
    kind: typeof LineKind.SPAN;
  }>;
  from: number;
  names: LineNames;
  step: 1 | -1;
}) {
  const { name, count } = span;
  if (name === null) {
    return count;
  }

  const beyond = linesNamed({
    names,
    name
  }).filter(line => (line - from) * step > 0);
  const inOrder = step === 1 ? beyond : beyond.toReversed();
  const found = inOrder[count - 1];
  if (found === undefined) {
    throw new GridLineError(`there is no line named ${name} to span to`);
  }

  return Math.abs(found - from);
}

/**
 * One axis of a child's placement as line numbers, by CSS's rules: a span
 * counts from the other side, two lines in the wrong order swap, and the same
 * line twice is one track. Throws a `GridLineError` for a line that is not there.
 */
export function resolvePlacement({ start, end, names, what }: {
  start: GridLine;
  end: GridLine;
  names: LineNames;
  /** `grid's columns`, for the message. */
  what: string;
}) {
  const startLine = start.kind === LineKind.LINE ? lineOf({
    line: start,
    names,
    suffix: START_SUFFIX,
    what
  }) : null;
  const endLine = end.kind === LineKind.LINE ? lineOf({
    line: end,
    names,
    suffix: END_SUFFIX,
    what
  }) : null;
  const hasBoth = startLine !== null && endLine !== null;
  if (hasBoth) {
    return {
      start: Math.min(startLine, endLine),
      span: Math.abs(endLine - startLine) || 1
    } satisfies Placement;
  }

  if (startLine !== null) {
    return {
      start: startLine,
      span: end.kind === LineKind.SPAN ? spanFrom({
        span: end,
        from: startLine,
        names,
        step: 1
      }) : 1
    } satisfies Placement;
  }

  if (endLine !== null) {
    const span = start.kind === LineKind.SPAN ? spanFrom({
      span: start,
      from: endLine,
      names,
      step: -1
    }) : 1;
    return {
      start: Math.max(1, endLine - span),
      span
    } satisfies Placement;
  }

  const span = [start, end].find(line => line.kind === LineKind.SPAN);
  const isPlainSpan = span?.kind === LineKind.SPAN && span.name === null;
  return {
    start: null,
    span: isPlainSpan ? span.count : 1
  } satisfies Placement;
}
