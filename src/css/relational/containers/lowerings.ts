import type { Run } from "./container-run.ts";
import type { TemplateElement } from "#src/css/relational/selectors/template-elements.js";
import type { ChildFacts } from "./container-children.ts";
import type { Folded } from "./container-alignment.ts";
import type { Declaration } from "#src/css/translate/types.js";
import { ElementType } from "#src/css/translate/engine/property-kit.js";
import { FlexBasisKind, type FlexItem } from "./flex-values.ts";
import { orientationOf } from "#src/css/translate/layout/layout-properties.js";
import { alignChildren, DISTRIBUTIONS, keepAtStart, NO_DISTRIBUTION, NO_SPACE } from "./container-alignment.ts";
import { rejectGrowth } from "./container-children.ts";
import { addLine, fail, failElement } from "./container-run.ts";

const COLUMN = "column";

const ROW = "row";

export const NO_WRAP = "nowrap";

export const WRAP = "flex-wrap";

const HORIZONTAL = "Horizontal";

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
  declarations: readonly Declaration[];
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

// Whether a stack lays out along a row: `flex-direction`, else `display: flex`, else WinUI's own vertical.
function isRowOf(declarations: readonly Declaration[]) {
  const computed = new Map<string, Declaration>();
  for (const declaration of declarations) {
    computed.set(declaration.property, declaration);
  }

  return (orientationOf(computed) ?? HORIZONTAL) === HORIZONTAL;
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

function lowerStack({ run, container, children, folded, declarations }: Lowering) {
  const isRow = isRowOf(declarations);
  keepAtStart({
    run,
    entry: folded.justifyContent,
    reason: "a stack-panel lays its children from the start; write the container as a <grid> with display: flex, which spaces them"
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
  keepAtStart({
    run,
    entry: folded.justifyContent,
    reason: "a grid's tracks are the ones grid-template-columns lists; give it a track of 1fr around the content instead"
  });
  keepAtStart({
    run,
    entry: folded.alignContent,
    reason: "a grid's tracks are the ones grid-template-rows lists; give it a track of 1fr around the content instead"
  });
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

// The tracks of a flex container written as a grid: one for each child, and the spacers `justify-content` asks for.
function flexTracks({ children, folded }: {
  children: readonly ChildFacts[];
  folded: Folded;
}) {
  const isShared = children.some(({ flex }) => flex.grow > 0);
  const space = isShared ? NO_SPACE : DISTRIBUTIONS.get(folded.justifyContent?.value ?? "") ?? NO_SPACE;
  const tracks: string[] = space.leading === null ? [] : [space.leading];
  const lines: number[] = [];
  for (const [i, child] of children.entries()) {
    const spacer = space.between;
    const isBetween = i > 0 && spacer !== null;
    if (isBetween) {
      tracks.push(spacer);
    }

    tracks.push(trackOf(child.flex));
    lines.push(tracks.length);
  }

  const { trailing } = space;
  const hasTrailing = trailing !== null;
  if (hasTrailing) {
    tracks.push(trailing);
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
  const isDirectionKnown = direction === undefined || direction.value === ROW || direction.value === COLUMN;
  if (!isDirectionKnown) {
    fail({
      run,
      declaration: direction.declaration,
      message: `flex-direction: ${direction.value} has no WinUI meaning (write row or column, and order the children as they should appear)`
    });
    return;
  }

  const isRow = direction?.value !== COLUMN;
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
    folded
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
