import { CONTAINER_MEMBERS, foldContainer, KIND_MEMBERS } from "./container-alignment.ts";
import { MARGIN_MEMBERS } from "./auto-margins.ts";
import { CHILD_MEMBERS, childFacts, reorder } from "./container-children.ts";
import { PLACEMENT_MEMBERS } from "./grid/grid-placement.ts";
import { TEMPLATE_MEMBERS } from "./grid/grid-template-facts.ts";
import { lowerGridTracks } from "./grid/lower-tracks.ts";
import { loweredMembers } from "./lowered-members.ts";
import { carryPlacements } from "./grid/carry-placements.ts";
import type { Run } from "./container-run.ts";
import type { TemplateElement } from "#src/css/relational/selectors/template-elements.js";
import type { Declaration } from "#src/css/translate/types.js";
import { FLEX_DISPLAYS, LOWERINGS, Mode, modeOf, NO_WRAP, reversedDirection, WRAP } from "./lowerings.ts";
import { failElement, take } from "./container-run.ts";
import type { RuleSubject } from "./container-rules.ts";
import { declarationsOf, ruleSubjects } from "./container-rules.ts";
import { ElementType } from "#src/css/translate/engine/property-kit.js";
import type { Context } from "#src/css/relational/selectors/resolve-selector.js";
import { generatedName } from "#src/css/relational/selectors/resolve-selector.js";
import type { Block } from "#src/css/parse/syntax/parser.js";
import type { Edit } from "#src/css/relational/style-edits.js";
import { removeDeclaration } from "#src/css/relational/declaration-ranges.js";

const PREFIX = "container|";

const FLOW = "flex-flow";

const DIRECTION = "flex-direction";

// What the lowering of an element took out of the rules that reach it.
function takeLowered({ run, element, mode, isReversed, declarations }: {
  run: Run;
  element: TemplateElement;
  mode: Mode;
  isReversed: boolean;
  declarations: readonly Declaration[];
}) {
  for (const declaration of declarations) {
    const { property } = declaration;
    const isContainerMember = CONTAINER_MEMBERS.includes(property);
    const isNoWrap = property === WRAP && declaration.value.trim().toLowerCase() === NO_WRAP;
    const isKind = mode === Mode.GRID_FLEX && KIND_MEMBERS.includes(property) && property !== WRAP;
    const isTurned = isReversed && (property === DIRECTION || property === FLOW);
    const isLowered = isContainerMember || isNoWrap || isKind || isTurned;
    if (isLowered) {
      take({
        run,
        declaration,
        element
      });
    }
  }
}

// What a container's rules say about it and its children is lowered to the generated classes of both.
function lowerContainer({ run, element, declarations, subjects }: {
  run: Run;
  element: TemplateElement;
  declarations: readonly Declaration[];
  subjects: readonly RuleSubject[];
}) {
  const folded = foldContainer(declarations);
  const mode = modeOf({
    element,
    folded
  });
  const isUnlowered = mode === null;
  if (isUnlowered) {
    return;
  }

  const facts = childFacts({
    run,
    children: run.context.elements.filter(candidate => candidate.parent === element && !candidate.isInstance),
    declarationsOf: child => declarationsOf({
      subjects,
      element: child
    })
  });
  const reversed = reversedDirection(folded);
  const children = reorder({
    run,
    container: element,
    children: facts,
    turn: {
      reversed: mode === Mode.GRID ? undefined : reversed,
      isPlaced: mode === Mode.GRID_FLEX
    }
  });
  const lowering = LOWERINGS.get(mode);
  lowering?.({
    run,
    container: element,
    children,
    folded
  });
  const hasClassedChild = children.some(child => run.lines.has(child.element));
  const hasOpaqueChild = element.childLevel.hasOpaque;
  const isUnreachable = hasClassedChild && hasOpaqueChild;
  if (isUnreachable) {
    failElement({
      run,
      element,
      message: "<element> holds a component or a snippet render, which cannot be given the class that carries its alignment; set it inside the component"
    });
  }

  const isGrid = mode === Mode.GRID;
  if (isGrid) {
    lowerGridTracks({
      run,
      container: element,
      folded,
      declarations,
      declarationsOf: child => declarationsOf({
        subjects,
        element: child
      })
    });
  }

  takeLowered({
    run,
    element,
    mode,
    isReversed: reversed !== undefined,
    declarations
  });
}

function isContainerOf({ element, declarations, subjects }: {
  element: TemplateElement;
  declarations: readonly Declaration[];
  subjects: readonly RuleSubject[];
}) {
  const isAligned = declarations.some(({ property }) => CONTAINER_MEMBERS.includes(property));
  const isGrid = element.name === ElementType.GRID;
  const folded = foldContainer(declarations);
  const isFlexGrid = isGrid && FLEX_DISPLAYS.has(folded.display?.value ?? "");
  const isTemplate = isGrid && declarations.some(({ property }) => TEMPLATE_MEMBERS.includes(property));
  const isReversed = reversedDirection(folded) !== undefined;
  const childMembers = [...CHILD_MEMBERS, ...MARGIN_MEMBERS, ...isGrid ? PLACEMENT_MEMBERS : []];
  const hasChildRule = subjects.some(subject => (
    subject.declarations.some(({ property }) => childMembers.includes(property))
    && subject.matched.some(child => child.parent === element)
  ));
  return isAligned || isFlexGrid || isTemplate || isReversed || hasChildRule;
}

// Each element with something to carry gets the class of its declarations, written once as a rule of no specificity.
function writeClasses({ context, lines }: {
  context: Context;
  lines: ReadonlyMap<TemplateElement, readonly string[]>;
}) {
  for (const [element, declarations] of lines) {
    const text = declarations.join("; ");
    const key = `${PREFIX}${text}`;
    const isNew = !context.names.has(key);
    const name = generatedName({
      context,
      key
    });
    if (isNew) {
      context.prelude.push(`:where(.${name}) { ${text}; }`);
    }

    context.given.set(element, [...context.given.get(element) ?? [], name]);
  }
}

/**
 * Lowers what a container's rules say about its children: `align-items`,
 * `justify-items`, `place-items`, `justify-content` and `align-content` on a
 * `<stack-panel>` or `<grid>`, `display: flex` on a `<grid>` (its tracks are
 * made from the children's `flex`), the children's `flex-grow`, `flex-basis` and
 * `order`. A Style applies to one element and cannot see its children; the markup
 * is known at build time, so each child gets a generated class carrying what it
 * needs, the declarations are taken out of the rules, and children with an
 * `order` are written in that order. The areas, names and automatic placement
 * of a grid are lowered with it (`lowerGridTracks`).
 */
export function lowerContainers({ context, blocks }: {
  context: Context;
  blocks: readonly Block[];
}) {
  const subjects = ruleSubjects({
    context,
    blocks,
    members: loweredMembers(blocks)
  });
  const run: Run = {
    context,
    reach: new Map(),
    taken: new Map(),
    lines: new Map(),
    moves: []
  };
  for (const subject of subjects) {
    for (const declaration of subject.declarations) {
      const reached = run.reach.get(declaration) ?? new Set<TemplateElement>();
      for (const element of subject.matched) {
        reached.add(element);
      }

      run.reach.set(declaration, reached);
    }
  }

  for (const element of context.elements.filter(candidate => !candidate.isInstance)) {
    const declarations = declarationsOf({
      subjects,
      element
    });
    if (isContainerOf({
      element,
      declarations,
      subjects
    })) {
      lowerContainer({
        run,
        element,
        declarations,
        subjects
      });
    }
  }

  carryPlacements({
    run,
    declarationsOf: element => declarationsOf({
      subjects,
      element
    })
  });
  const edits: Edit[] = [];
  for (const [declaration, reached] of run.reach) {
    const lowered = run.taken.get(declaration);
    const isLoweredEverywhere = lowered !== undefined && lowered.size === reached.size;
    if (isLoweredEverywhere) {
      edits.push(
        removeDeclaration({
          context,
          declaration
        })
      );
    }
  }

  writeClasses({
    context,
    lines: run.lines
  });
  return {
    edits,
    moves: run.moves
  };
}
