import type { Expansion, ExpansionInput, PropertyGroup } from "#src/css/translate/engine/property-kit.js";
import { keywordExpansions } from "./keyword-shorthands.ts";
import { logicalExpansions } from "./logical-shorthands.ts";
import { longhand, MAX_BOX_VALUES } from "./shorthands.ts";
import { expandTypeRamp } from "#src/css/translate/text/type-ramp.js";
import { splitSlash } from "#src/css/parse/math/values.js";
import { gridLonghands, GridProperty, gridTemplateLonghands } from "#src/css/translate/layout/grid/grid-shorthand.js";
import type { GridLonghand } from "#src/css/translate/layout/grid/grid-shorthand.js";

const GRID_LINE = /^(auto|\d+|span\s+\d+)$/iu;

function expandArea({ declaration, reader }: ExpansionInput) {
  const lines = splitSlash(declaration.value);
  const isNumbered = lines.length <= MAX_BOX_VALUES && lines.every(line => GRID_LINE.test(line));
  if (!isNumbered) {
    reader.expected("lines separated by /, such as 2 / 3 / span 2 / span 2 (a named area has no WinUI meaning here: the component build turns it into lines, in a top-level rule for a child of a <grid> written in the same component)");
    return [];
  }

  const [rowStart = "", columnStart = "auto", rowEnd = "auto", columnEnd = "auto"] = lines;
  const placements: [string, string][] = [
    ["grid-row-start", rowStart],
    ["grid-column-start", columnStart],
    ["grid-row-end", rowEnd],
    ["grid-column-end", columnEnd]
  ];
  return placements.map(([property, value]) => longhand({
    declaration,
    property,
    value
  }));
}

// Areas and automatic placement are the lowering's (it knows the children): what is left of them here has a reason of its own.
function gridExpansion(read: (value: string) => readonly GridLonghand[] | null) {
  return ({ declaration, reader }: ExpansionInput) => {
    const longhands = read(declaration.value);
    if (longhands === null) {
      reader.expected("rows / columns");
      return [];
    }

    return longhands
      .filter(([property, value]) => property !== GridProperty.AREAS || value !== "none")
      .map(([property, value]) => longhand({
        declaration,
        property,
        value
      }));
  };
}

const buildExpansions = new Map<string, Expansion>([
  ...logicalExpansions(),
  ...keywordExpansions(),
  ["grid-area", expandArea],
  ["grid-template", gridExpansion(gridTemplateLonghands)],
  ["grid", gridExpansion(gridLonghands)],
  ["font", expandTypeRamp]
]);

/**
 * The shorthands only the build expands: the logical properties (`margin-inline`,
 * `padding-block-start`, `inline-size`...) as their physical counterparts, the
 * keywords the property table has no word for (`thin`, `flow-root`), `grid-area`,
 * `grid-template`, and `font: var(--type-title)`, a step of WinUI's type ramp. A
 * sheet reaches a window already expanded, so these are no part of
 * its runtime; a `style` attribute has no use of them.
 */
export function buildShorthandGroups() {
  return [{
    members: [],
    lower: () => [],
    shorthands: buildExpansions
  } satisfies PropertyGroup];
}
