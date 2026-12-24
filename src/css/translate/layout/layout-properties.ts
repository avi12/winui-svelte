import { ElementType, enumMap, setter, simple } from "#src/css/translate/engine/property-kit.js";
import type { GroupInput, Output } from "#src/css/translate/engine/property-kit.js";
import type { Declaration } from "#src/css/translate/types.js";
import type { Reader } from "#src/css/parse/syntax/reader.js";

const ALIGNMENTS = enumMap([
  ["start", "Start"],
  ["flex-start", "Start"],
  ["end", "End"],
  ["flex-end", "End"],
  ["center", "Center"],
  // Off a canvas there is no anchor to center on, and CSS centers in the cell
  ["anchor-center", "Center"],
  ["stretch", "Stretch"],
  ["normal", "Stretch"],
  ["auto", "Stretch"]
]);

/** The values of `display` the lowering accepts. */
export const DISPLAY_KEYWORDS = new Set(["none", "block", "inline", "inline-block", "flex", "inline-flex", "grid", "inline-grid", "contents"]);

/** `overflow-x` and `overflow-y` keywords, as the ScrollBarVisibility of a scroll viewer. */
export const SCROLL_BAR_VISIBILITIES = enumMap([
  ["auto", "Auto"],
  ["scroll", "Visible"],
  ["hidden", "Disabled"],
  ["clip", "Disabled"]
]);

/** `flex-direction`. */
export const flexDirections = enumMap([
  ["row", "Horizontal"],
  ["column", "Vertical"]
]);

/** `align-self` and `justify-self`: CSS's start and end are WinUI's Top and Bottom, or Left and Right. */
export function alignmentProperty({ member, property, startName, endName }: {
  member: string;
  property: string;
  startName: string;
  endName: string;
}) {
  const names = new Map(ALIGNMENTS);
  const isHorizontal = property === "HorizontalAlignment";
  if (isHorizontal) {
    names.set("left", "Start");
    names.set("right", "End");
  }

  return simple({
    member,
    property,
    parse(reader) {
      const word = reader.single();
      const found = word === null ? null : reader.keyword({
        token: word,
        choices: names
      });
      const isFoundMissing = found === null;
      if (isFoundMissing) {
        return null;
      }

      const isStart = found === "Start";
      if (isStart) {
        return startName;
      }

      return found === "End" ? endName : found;
    }
  });
}

/** The orientation a flex container lays out in, from its `flex-direction` and `display`; null when neither says. */
function orientationOf(computed: ReadonlyMap<string, Declaration>) {
  const direction = computed.get("flex-direction")?.value.toLowerCase();
  const isColumn = direction === "column";
  if (isColumn) {
    return "Vertical";
  }

  const isRow = direction === "row";
  if (isRow) {
    return "Horizontal";
  }

  const display = computed.get("display")?.value.toLowerCase() ?? "";
  return ["flex", "inline-flex"].includes(display) ? "Horizontal" : null;
}

function describeType(elementType: string | null) {
  return elementType === null ? "this element" : `<${elementType}>`;
}

/** `display`: `none` collapses; flex and grid are checked against the element's type. */
export function display(input: GroupInput) {
  const reader = input.reading("display");
  const word = reader.single()?.toLowerCase();
  const isWordMissing = word === undefined;
  if (isWordMissing) {
    return [];
  }

  if (!DISPLAY_KEYWORDS.has(word)) {
    reader.expectedToken({
      what: `one of ${[...DISPLAY_KEYWORDS].join(", ")}`,
      token: word
    });
    return [];
  }

  const isNone = word === "none";
  if (isNone) {
    return [setter({
      property: "Visibility",
      value: "Collapsed"
    })];
  }

  const { elementType } = input.options;
  const isFlex = word.endsWith("flex");
  const isGrid = word.endsWith("grid");
  const isKnownType = elementType !== null;
  const isFlexOnStack = elementType === ElementType.STACK_PANEL;
  const isGridOnGrid = elementType === ElementType.GRID;
  const isFlexOnWrongType = isFlex && isKnownType && !isFlexOnStack;
  if (isFlexOnWrongType) {
    reader.error(`display: ${word} has no WinUI meaning on ${describeType(elementType)} (a flex row or column is a <stack-panel>; use grid for two dimensions)`);
    return [];
  }

  const isGridOnWrongType = isGrid && isKnownType && !isGridOnGrid;
  if (isGridOnWrongType) {
    reader.error(`display: ${word} has no WinUI meaning on ${describeType(elementType)} (only a <grid> lays out in rows and columns)`);
    return [];
  }

  // flex-direction names the orientation when it is there.
  const hasDirection = input.computed.has("flex-direction");
  const isHorizontalStack = isFlex && isFlexOnStack && !hasDirection;
  return isHorizontalStack ? [setter({
    property: "Orientation",
    value: "Horizontal"
  })] : [];
}

function gapLength(reader: Reader | undefined) {
  return reader === undefined ? null : reader.length(reader.single() ?? "");
}

function gridSpacing({ row, column }: {
  row: string | null;
  column: string | null;
}) {
  return [
    ...row === null ? [] : [setter({
      property: "RowSpacing",
      value: row
    })],
    ...column === null ? [] : [setter({
      property: "ColumnSpacing",
      value: column
    })]
  ];
}

// A stack spaces its children along its orientation.
function stackSpacing({ input, row, column }: {
  input: GroupInput;
  row: string | null;
  column: string | null;
}) {
  const isVertical = (orientationOf(input.computed) ?? "Vertical") === "Vertical";
  const along = isVertical ? row : column;
  return along === null ? [] : [setter({
    property: "Spacing",
    value: along
  })];
}

/** `row-gap` and `column-gap`: a grid's RowSpacing and ColumnSpacing, or a stack's Spacing. */
export function gap(input: GroupInput) {
  const { elementType } = input.options;
  const rowReader = input.readers.get("row-gap");
  const columnReader = input.readers.get("column-gap");
  const row = gapLength(rowReader);
  const column = gapLength(columnReader);
  const isGrid = elementType === ElementType.GRID;
  if (isGrid) {
    return gridSpacing({
      row,
      column
    });
  }

  const isStack = elementType === ElementType.STACK_PANEL;
  if (isStack) {
    return stackSpacing({
      input,
      row,
      column
    });
  }

  const reader = rowReader ?? columnReader;
  const canReportGap = elementType !== null && reader !== undefined;
  if (canReportGap) {
    reader.error(`gap has no WinUI meaning on ${describeType(elementType)} (only <stack-panel> has Spacing and <grid> has RowSpacing and ColumnSpacing)`);
  }

  return [];
}

const CLIPPED = "Disabled";

/** `overflow-x` and `overflow-y`: a scroll viewer's scroll bar visibility; what only clips is another element's too. */
export function overflow(input: GroupInput) {
  const outputs: Output[] = [];
  const axes: [string, string][] = [
    ["overflow-x", "HorizontalScrollBarVisibility"],
    ["overflow-y", "VerticalScrollBarVisibility"]
  ];
  for (const [member, property] of axes) {
    const reader = input.readers.get(member);
    const word = reader?.single()?.toLowerCase();
    const isClipped = reader !== undefined && word !== undefined && word !== "visible";
    if (!isClipped) {
      continue;
    }

    const visibility = reader.keyword({
      token: word,
      choices: SCROLL_BAR_VISIBILITIES
    });
    const { elementType } = input.options;
    const isElsewhere = visibility !== null && elementType !== null && elementType !== ElementType.SCROLL_VIEWER;
    if (isElsewhere) {
      // The opt-in overflow clip group reads the rest
      const isClip = visibility === CLIPPED;
      if (!isClip) {
        reader.error(`${member}: ${word} has no WinUI meaning on ${describeType(elementType)} (scrolling belongs to a <scroll-viewer>)`);
      }
    } else if (visibility !== null) {
      outputs.push(
        setter({
          property,
          value: visibility
        })
      );
    }
  }

  return outputs;
}
