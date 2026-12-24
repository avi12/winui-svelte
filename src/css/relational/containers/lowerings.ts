import type { Run } from "./container-run.ts";
import type { TemplateElement } from "#src/css/relational/selectors/template-elements.js";
import type { ChildFacts } from "./container-children.ts";
import type { Folded } from "./container-alignment.ts";
import { ElementType } from "#src/css/translate/engine/property-kit.js";
import { FlexBasisKind, type FlexItem } from "./flex-values.ts";
import { alignChildren, DISTRIBUTIONS, flexDistribution, keepAtStart, NO_DISTRIBUTION } from "./container-alignment.ts";
import type { Distribution } from "./container-alignment.ts";
import { rejectGrowth } from "./container-children.ts";
import { addLine, fail, failElement } from "./container-run.ts";

const COLUMN = "column";

const ROW = "row";

const REVERSE = "-reverse";

const DIRECTIONS: ReadonlySet<string> = new Set([ROW, COLUMN, `${ROW}${REVERSE}`, `${COLUMN}${REVERSE}`]);

// Where a reversed stack starts: these keep its children where a stack-panel lays them.
const STACK_NEAR_EDGES: ReadonlySet<string> = new Set(["flex-end", "start", "left"]);

const FREE_SPACE = "1fr";

export const NO_WRAP = "nowrap";

export const WRAP = "flex-wrap";

export const FLEX_DISPLAYS: ReadonlySet<string> = new Set(["flex", "inline-flex"]);

/** How a flex or grid container is laid out. */
export const Mode = {
  STACK: "stack",
  GRID: "grid",
  GRID_FLEX: "grid-flex"
} as const;

/** One of {@link Mode}. */
export type Mode = typeof Mode[keyof typeof Mode];

interface Lowering {
  run: Run;
  container: TemplateElement;
  children: readonly ChildFacts[];
  folded: Folded;
}

/** The layout mode the declarations of a container ask for. */
export function modeOf({ element, folded }: {
  element: TemplateElement;
  folded: Folded;
}) {
  const isStack = element.name === ElementType.STACK_PANEL;
  if (isStack) {
    return Mode.STACK;
  }

  const isGrid = element.name === ElementType.GRID;
  const isFlex = FLEX_DISPLAYS.has(folded.display?.value ?? "");
  const gridMode = isFlex ? Mode.GRID_FLEX : Mode.GRID;
  return isGrid ? gridMode : null;
}

function trackOf(item: FlexItem) {
  const pixels = item.basis.kind === FlexBasisKind.LENGTH ? item.basis.pixels : 0;
  const hasShare = item.grow > 0;
  if (hasShare) {
    return pixels > 0 ? `minmax(${pixels}px, ${item.grow}fr)` : `${item.grow}fr`;
  }

  return pixels > 0 ? `${pixels}px` : "auto";
}

/** The direction of a flex container when it runs backwards (`row-reverse`, `column-reverse`). */
export function reversedDirection(folded: Folded) {
  const { direction } = folded;
  return direction?.value.endsWith(REVERSE) === true ? direction : undefined;
}

// Whether a flex container lays out along a row, which is CSS's own direction.
function isRowOf({ direction }: Folded) {
  return direction?.value.startsWith(COLUMN) !== true;
}

// The cross axis of a flex container: each child aligns itself on it.
function alignCross({ run, folded, children, isRow }: {
  run: Run;
  folded: Folded;
  children: readonly ChildFacts[];
  isRow: boolean;
}) {
  const cross = folded.alignItems;
  const hasCross = cross !== undefined;
  if (hasCross) {
    alignChildren({
      run,
      entry: cross,
      property: isRow ? "align-self" : "justify-self",
      children: children.map(({ element }) => element)
    });
  }
}

// A stack starts from its near edge, so a reversed one is written in the direction WinUI has, with its children turned around.
function lowerStackDirection({ run, container, folded }: Lowering) {
  const reversed = reversedDirection(folded);
  const isForward = reversed === undefined;
  if (isForward) {
    keepAtStart({
      run,
      entry: folded.justifyContent,
      reason: "a stack-panel lays its children from the start; write the container as a <grid> with display: flex, which spaces them"
    });
    return;
  }

  const isAtNearEdge = STACK_NEAR_EDGES.has(folded.justifyContent?.value ?? "");
  if (!isAtNearEdge) {
    fail({
      run,
      declaration: reversed.declaration,
      message: `${reversed.declaration.property}: ${reversed.value} has no WinUI meaning here (it packs the children at the far edge, and a stack-panel packs them at the near one; write justify-content: flex-end for the near edge, or the container as a <grid> with display: flex)`
    });
  }

  addLine({
    run,
    element: container,
    line: `flex-direction: ${reversed.value.slice(0, -REVERSE.length)}`
  });
}

// The free space `margin-left: auto` takes in a flex row is a grid's; in a stack it would do nothing.
function rejectAutoMargins({ run, folded, children, isRow }: Lowering & {
  isRow: boolean;
}) {
  const isFlex = folded.direction !== undefined || FLEX_DISPLAYS.has(folded.display?.value ?? "");
  const [near, far] = isRow ? ["left", "right"] as const : ["top", "bottom"] as const;
  for (const { element, margins } of isFlex ? children : []) {
    const isPushed = margins[near] || margins[far];
    if (isPushed) {
      failElement({
        run,
        element,
        message: `margin-${margins[near] ? near : far}: auto on <element> has no free space to take in a <stack-panel>, which is as long as its children; write the container as a <grid> with display: flex`
      });
    }
  }
}

function lowerStack(input: Lowering) {
  const { run, container, children, folded } = input;
  const isRow = isRowOf(folded);
  lowerStackDirection(input);
  rejectAutoMargins({
    ...input,
    isRow
  });
  alignCross({
    run,
    folded,
    children,
    isRow
  });

  for (const child of children) {
    const { basis, grow } = child.flex;
    const hasShare = grow > 0;
    if (hasShare) {
      rejectGrowth({
        run,
        container,
        child
      });
    }

    const hasLength = basis.kind === FlexBasisKind.LENGTH && basis.pixels > 0;
    if (hasLength) {
      addLine({
        run,
        element: child.element,
        line: `${isRow ? "width" : "height"}: ${basis.pixels}px`
      });
    }
  }
}

function lowerGrid({ run, children, folded }: Lowering) {
  const elements = children.map(({ element }) => element);
  const { alignItems, justifyItems } = folded;
  const hasAlignItems = alignItems !== undefined;
  if (hasAlignItems) {
    alignChildren({
      run,
      entry: alignItems,
      property: "align-self",
      children: elements
    });
  }

  const hasJustifyItems = justifyItems !== undefined;
  if (hasJustifyItems) {
    alignChildren({
      run,
      entry: justifyItems,
      property: "justify-self",
      children: elements
    });
  }
}

// The space a flex container leaves around a child: before it, and after it when nothing comes next.
interface FreeSpace {
  before: string | null;
  after: string | null;
}

// An auto margin takes the free space before justify-content sees any, and growth takes it before both.
function freeSpaces({ children, distribution, isRow }: {
  children: readonly ChildFacts[];
  distribution: Distribution;
  isRow: boolean;
}) {
  const [near, far] = isRow ? ["left", "right"] as const : ["top", "bottom"] as const;
  const isShared = children.some(({ flex }) => flex.grow > 0);
  const hasAutoMargin = children.some(({ margins }) => margins[near] || margins[far]);
  return children.map(({ margins }, i) => {
    if (isShared) {
      return {
        before: null,
        after: null
      } satisfies FreeSpace;
    }

    const isLast = i === children.length - 1;
    if (hasAutoMargin) {
      return {
        before: margins[near] ? FREE_SPACE : null,
        after: margins[far] ? FREE_SPACE : null
      } satisfies FreeSpace;
    }

    return {
      before: i === 0 ? distribution.leading : distribution.between,
      after: isLast ? distribution.trailing : null
    } satisfies FreeSpace;
  });
}

// The tracks of a flex container written as a grid: one for each child, and the ones that take the free space.
function flexTracks({ children, folded, isRow }: {
  children: readonly ChildFacts[];
  folded: Folded;
  isRow: boolean;
}) {
  const tracks: string[] = [];
  const lines: number[] = [];
  const spaces = freeSpaces({
    children,
    isRow,
    distribution: flexDistribution({
      value: folded.justifyContent?.value ?? "",
      isReversed: reversedDirection(folded) !== undefined
    })
  });
  for (const [i, child] of children.entries()) {
    const { before = null, after = null } = spaces[i] ?? {};
    tracks.push(...before === null ? [] : [before], trackOf(child.flex));
    lines.push(tracks.length);
    tracks.push(...after === null ? [] : [after]);
  }

  return {
    tracks,
    lines
  };
}

// A flex container written as a grid: a track for each child (and for the space
// `justify-content` leaves), each child in its own.
function lowerGridFlex({ run, container, children, folded }: Lowering) {
  const { direction, justifyContent } = folded;
  const isDirectionKnown = direction === undefined || DIRECTIONS.has(direction.value);
  if (!isDirectionKnown) {
    fail({
      run,
      declaration: direction.declaration,
      message: `flex-direction: ${direction.value} has no WinUI meaning (row, column, row-reverse or column-reverse)`
    });
    return;
  }

  const isRow = isRowOf(folded);
  const axis = isRow ? "column" : "row";
  if (!container.childLevel.isStatic) {
    failElement({
      run,
      element: container,
      message: `<element> is a flex container whose tracks are made from its children, and it holds an {#each}, an {#if} or a component, so how many there are is not known at build time; write grid-template-${axis}s and place each child with grid-${axis}`
    });
    return;
  }

  const isJustifyKnown = justifyContent === undefined
    || DISTRIBUTIONS.has(justifyContent.value)
    || NO_DISTRIBUTION.has(justifyContent.value);
  if (!isJustifyKnown) {
    fail({
      run,
      declaration: justifyContent.declaration,
      message: `justify-content: ${justifyContent.value} has no WinUI meaning (start, end, center, space-between, space-around or space-evenly)`
    });
  }

  const { tracks, lines } = flexTracks({
    children,
    folded,
    isRow
  });
  addLine({
    run,
    element: container,
    line: `grid-template-${axis}s: ${tracks.join(" ")}`
  });
  for (const [i, child] of children.entries()) {
    addLine({
      run,
      element: child.element,
      line: `grid-${axis}: ${lines[i]}`
    });
  }

  alignCross({
    run,
    folded,
    children,
    isRow
  });
}

export const LOWERINGS = new Map<Mode, (input: Lowering) => void>([
  [Mode.STACK, lowerStack],
  [Mode.GRID, lowerGrid],
  [Mode.GRID_FLEX, lowerGridFlex]
]);
