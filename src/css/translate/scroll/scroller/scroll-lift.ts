import type { Block } from "#src/css/parse/syntax/parser.js";
import { declarationsOf, ruleSubjects } from "#src/css/relational/containers/container-rules.js";
import type { RuleSubject } from "#src/css/relational/containers/container-rules.js";
import { declarationOffset, removeDeclaration } from "#src/css/relational/declaration-ranges.js";
import { type Context, generatedName, give, report } from "#src/css/relational/selectors/context.js";
import type { TemplateElement } from "#src/css/relational/selectors/template-elements.js";
import type { Declaration } from "#src/css/translate/types.js";

// CSS says where a scroll snaps on each child, and lets a scroller anchor to any
// child; WinUI says the first once, on the scroll viewer, and has each child
// that may be an anchor say so. The markup is known at build time, so what the
// children say goes up to the scroll viewer, and its `overflow-anchor` down to them.

const PREFIX = "scroll|";
const SCROLL_VIEWER = "scroll-viewer";
const STACK_PANEL = "stack-panel";
const SNAP_TYPE = "scroll-snap-type";
const SNAP_ALIGN = "scroll-snap-align";
const SNAP_STOP = "scroll-snap-stop";
const ANCHOR = "overflow-anchor";
const NONE = "none";
const AUTO = "auto";
const NORMAL = "normal";
const ALWAYS = "always";
const MEMBERS: ReadonlySet<string> = new Set([SNAP_TYPE, SNAP_ALIGN, SNAP_STOP, ANCHOR]);

interface Lift {
  readonly context: Context;
  readonly subjects: readonly RuleSubject[];
  /** The elements each declaration of a child was taken up from. */
  readonly taken: Map<Declaration, Set<TemplateElement>>;
}

function declarationOf({ lift, element, member }: {
  lift: Lift;
  element: TemplateElement;
  member: string;
}) {
  return declarationsOf({
    subjects: lift.subjects,
    element
  }).findLast(({ property }) => property === member);
}

function valueOf({ initial, ...rest }: Parameters<typeof declarationOf>[0] & {
  initial: string;
}) {
  return declarationOf(rest)?.value.trim().toLowerCase() ?? initial;
}

function childrenOf({ context, element }: {
  context: Context;
  element: TemplateElement;
}) {
  return context.elements.filter(candidate => candidate.parent === element && candidate.tag !== null);
}

function giveLine({ context, element, line }: {
  context: Context;
  element: TemplateElement;
  line: string;
}) {
  const key = `${PREFIX}${line}`;
  const isNew = !context.names.has(key);
  const name = generatedName({
    context,
    key
  });
  if (isNew) {
    context.prelude.push(`:where(.${name}) { ${line}; }`);
  }

  give({
    context,
    element,
    name
  });
}

function takeUp({ lift, element }: {
  lift: Lift;
  element: TemplateElement;
}) {
  const own = declarationsOf({
    subjects: lift.subjects,
    element
  }).filter(({ property }) => property === SNAP_ALIGN || property === SNAP_STOP);
  for (const declaration of own) {
    const known = lift.taken.get(declaration) ?? new Set<TemplateElement>();
    known.add(element);
    lift.taken.set(declaration, known);
  }
}

// Why the children of a scroll viewer cannot be its snap points, or null.
function snapFault({ items, aligns, stops }: {
  items: readonly TemplateElement[];
  aligns: ReadonlySet<string>;
  stops: ReadonlySet<string>;
}) {
  const isEmpty = items.length === 0;
  if (isEmpty) {
    return `${SNAP_TYPE} snaps to the children of one <${STACK_PANEL}> in the <${SCROLL_VIEWER}>, and this component writes none; wrap each item in an element here`;
  }

  const isUnaligned = aligns.size === 1 && aligns.has(NONE);
  if (isUnaligned) {
    return `${SNAP_TYPE} has nothing to snap to: give the children of the <${STACK_PANEL}> a ${SNAP_ALIGN}`;
  }

  const isMixed = aligns.size > 1 || stops.size > 1;
  return isMixed ? `the children differ in ${aligns.size > 1 ? SNAP_ALIGN : SNAP_STOP}, and WinUI aligns every snap point of a <${SCROLL_VIEWER}> alike: write one value for all of them` : null;
}

function liftSnapping({ lift, scroller, content }: {
  lift: Lift;
  scroller: TemplateElement;
  content: TemplateElement | undefined;
}) {
  const type = declarationOf({
    lift,
    element: scroller,
    member: SNAP_TYPE
  });
  const isIdle = type === undefined || type.value.trim().toLowerCase() === NONE;
  if (isIdle) {
    return;
  }

  const items = content?.tag === STACK_PANEL ? childrenOf({
    context: lift.context,
    element: content
  }) : [];
  const aligns = new Set(items.map(element => valueOf({
    lift,
    element,
    member: SNAP_ALIGN,
    initial: NONE
  })));
  const stops = new Set(items.map(element => valueOf({
    lift,
    element,
    member: SNAP_STOP,
    initial: NORMAL
  })));
  const fault = snapFault({
    items,
    aligns,
    stops
  });
  const hasFault = fault !== null;
  if (hasFault) {
    report({
      context: lift.context,
      message: fault,
      at: declarationOffset({
        context: lift.context,
        declaration: type
      })
    });
    return;
  }

  const [align = NONE] = aligns;
  giveLine({
    context: lift.context,
    element: scroller,
    line: `${SNAP_ALIGN}: ${align}${stops.has(ALWAYS) ? `; ${SNAP_STOP}: ${ALWAYS}` : ""}`
  });
  for (const element of items) {
    takeUp({
      lift,
      element
    });
  }
}

function lowerAnchors({ lift, scroller, content }: {
  lift: Lift;
  scroller: TemplateElement;
  content: TemplateElement | undefined;
}) {
  const isAnchored = valueOf({
    lift,
    element: scroller,
    member: ANCHOR,
    initial: NONE
  }) === AUTO;
  const candidates = isAnchored && content !== undefined ? childrenOf({
    context: lift.context,
    element: content
  }) : [];
  for (const element of candidates) {
    giveLine({
      context: lift.context,
      element,
      line: `${ANCHOR}: ${AUTO}`
    });
  }
}

/**
 * Takes the `scroll-snap-align` and `scroll-snap-stop` of a scroll viewer's
 * children up to it, and its `overflow-anchor: auto` down to them; the edits
 * take what went up out of the children's rules.
 */
export function liftScrolling({ context, blocks }: {
  context: Context;
  blocks: readonly Block[];
}) {
  const lift: Lift = {
    context,
    subjects: ruleSubjects({
      context,
      blocks,
      members: MEMBERS
    }),
    taken: new Map()
  };
  const scrollers = lift.subjects.length === 0 ? [] : context.elements.filter(({ tag }) => tag === SCROLL_VIEWER);
  for (const scroller of scrollers) {
    const [content] = childrenOf({
      context,
      element: scroller
    });
    liftSnapping({
      lift,
      scroller,
      content
    });
    lowerAnchors({
      lift,
      scroller,
      content
    });
  }

  return [...lift.taken].flatMap(([declaration, elements]) => {
    const reached = new Set(lift.subjects.filter(subject => subject.declarations.includes(declaration)).flatMap(({ matched }) => matched));
    const isTakenEverywhere = elements.size === reached.size;
    if (!isTakenEverywhere) {
      return [];
    }

    return [removeDeclaration({
      context,
      declaration
    })];
  });
}
