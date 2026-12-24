import type { Declaration } from "#src/css/translate/types.js";
import { AUTO_LINE, LineKind, needsGrid, parseGridLine } from "#src/css/translate/layout/grid/grid-lines.js";
import type { GridLine } from "#src/css/translate/layout/grid/grid-lines.js";
import { splitSlash } from "#src/css/parse/math/values.js";
import { TemplateError } from "./grid-template-facts.ts";

/** The four sides of a child's place in a grid. */
export const PlaceSide = {
  ROW_START: "grid-row-start",
  COLUMN_START: "grid-column-start",
  ROW_END: "grid-row-end",
  COLUMN_END: "grid-column-end"
} as const;

/** One of the sides in `PlaceSide`. */
export type PlaceSide = (typeof PlaceSide)[keyof typeof PlaceSide];

// The sides each shorthand writes, in its order, and which earlier one a missing side copies when that is a name.
const SHORTHANDS = new Map<string, readonly {
  readonly side: PlaceSide;
  readonly copies: number;
}[]>([
  ["grid-area", [
    {
      side: PlaceSide.ROW_START,
      copies: 0
    },
    {
      side: PlaceSide.COLUMN_START,
      copies: 0
    },
    {
      side: PlaceSide.ROW_END,
      copies: 0
    },
    {
      side: PlaceSide.COLUMN_END,
      copies: 1
    }
  ]],
  ["grid-row", [
    {
      side: PlaceSide.ROW_START,
      copies: 0
    },
    {
      side: PlaceSide.ROW_END,
      copies: 0
    }
  ]],
  ["grid-column", [
    {
      side: PlaceSide.COLUMN_START,
      copies: 0
    },
    {
      side: PlaceSide.COLUMN_END,
      copies: 0
    }
  ]]
]);

/** The properties of a child that place it in a grid. */
export const PLACEMENT_MEMBERS: readonly string[] = [...SHORTHANDS.keys(), ...Object.values(PlaceSide)];

/** Where the rules put a child, side by side, and the declaration each side came from. */
export type PlaceFacts = ReadonlyMap<PlaceSide, {
  readonly line: GridLine;
  readonly declaration: Declaration;
}>;

function readLine({ text, declaration }: {
  text: string;
  declaration: Declaration;
}) {
  const line = parseGridLine(text);
  if (line === null) {
    throw new TemplateError({
      declaration,
      message: `${declaration.property}: expected a line number, a line or area name, \`span n\` or auto, found "${text}"`
    });
  }

  return line;
}

// The side a shorthand leaves out is the name before it, or auto.
function copied(line: GridLine | undefined) {
  const isName = line?.kind === LineKind.LINE && line.name !== null && line.count === 1;
  return isName ? line : AUTO_LINE;
}

function linesOf(declaration: Declaration) {
  const { property, value } = declaration;
  const sides = SHORTHANDS.get(property);
  const texts = sides === undefined ? [value] : splitSlash(value);
  const isTooLong = sides !== undefined && texts.length > sides.length;
  if (isTooLong) {
    throw new TemplateError({
      declaration,
      message: `${property}: expected at most ${sides.length} lines separated by /, found "${value}"`
    });
  }

  const written = texts.map(text => readLine({
    text,
    declaration
  }));
  if (sides === undefined) {
    return Object.values(PlaceSide).filter(side => side === property).map(side => [side, written[0] ?? AUTO_LINE] as const);
  }

  const lines: GridLine[] = [];
  for (const [i, { copies }] of sides.entries()) {
    lines.push(written[i] ?? copied(lines[copies]));
  }

  return sides.map(({ side }, i) => [side, lines[i] ?? AUTO_LINE] as const);
}

/** Where a child's declarations put it, the last one of each side winning. */
export function foldPlacement(declarations: readonly Declaration[]) {
  const facts = new Map<PlaceSide, {
    line: GridLine;
    declaration: Declaration;
  }>();
  for (const declaration of declarations.filter(({ property }) => PLACEMENT_MEMBERS.includes(property))) {
    for (const [side, line] of linesOf(declaration)) {
      facts.set(side, {
        line,
        declaration
      });
    }
  }

  return facts satisfies PlaceFacts;
}

/** Whether a declaration's place cannot be read without its grid: it names a line or counts from the end. */
export function isNamedPlace(declaration: Declaration) {
  return splitSlash(declaration.value).some(text => {
    const line = parseGridLine(text);
    return line !== null && needsGrid(line);
  });
}
