import type { Block } from "#src/css/parse/syntax/parser.js";
import { BlockKind } from "#src/css/parse/syntax/parser.js";
import { flattenRule } from "#src/css/relational/selectors/flatten.js";
import type { Declaration } from "#src/css/translate/types.js";
import { isAutoMargin, MARGIN_MEMBERS } from "./auto-margins.ts";
import { CONTAINER_MEMBERS, foldContainer, KIND_MEMBERS, NO_DISTRIBUTION } from "./container-alignment.ts";
import { CHILD_MEMBERS } from "./container-children.ts";
import { isNamedPlace, PLACEMENT_MEMBERS } from "./grid/grid-placement.ts";
import { foldTemplate, hasFlow, hasNames, TEMPLATE_MEMBERS, TemplateError } from "./grid/grid-template-facts.ts";
import { FLEX_DISPLAYS } from "./lowerings.ts";

const FLEX_DIRECTIONS: ReadonlySet<string> = new Set(["flex-direction", "flex-flow"]);

function declarationsOf(blocks: readonly Block[]) {
  return blocks.filter(block => block.kind === BlockKind.RULE).flatMap(rule => flattenRule({
    rule,
    parent: null
  })).filter(({ wrappers }) => wrappers.length === 0).flatMap(({ declarations }) => declarations);
}

// Whether a declaration of a grid needs its children; one nobody can read is the lowering's to report.
function isGridOfNames(declaration: Declaration) {
  try {
    const entries = foldTemplate([declaration]);
    return hasFlow(entries) || hasNames(entries);
  } catch (error) {
    if (!(error instanceof TemplateError)) {
      throw error;
    }

    return true;
  }
}

function isDistributed(declaration: Declaration) {
  const { justifyContent, alignContent } = foldContainer([declaration]);
  return [justifyContent, alignContent].some(entry => entry !== undefined && !NO_DISTRIBUTION.has(entry.value));
}

function needsGridMembers(declaration: Declaration) {
  const { property } = declaration;
  const isTemplate = TEMPLATE_MEMBERS.includes(property) && isGridOfNames(declaration);
  const isPlace = PLACEMENT_MEMBERS.includes(property) && isNamedPlace(declaration);
  return isTemplate || isPlace || isDistributed(declaration);
}

function isFlex(declaration: Declaration) {
  const { display } = foldContainer([declaration]);
  return FLEX_DISPLAYS.has(display?.value ?? "") || FLEX_DIRECTIONS.has(declaration.property);
}

/**
 * The properties to match against the markup for a sheet. A selector that the
 * markup cannot decide is an error, so the tracks and places of a grid and the
 * margins of a child are among them only when the sheet has something that
 * needs them.
 */
export function loweredMembers(blocks: readonly Block[]) {
  const declarations = declarationsOf(blocks);
  const hasAutoMargins = declarations.some(isAutoMargin) && declarations.some(isFlex);
  return new Set([
    ...CONTAINER_MEMBERS,
    ...CHILD_MEMBERS,
    ...KIND_MEMBERS,
    ...declarations.some(needsGridMembers) ? [...TEMPLATE_MEMBERS, ...PLACEMENT_MEMBERS] : [],
    ...hasAutoMargins ? MARGIN_MEMBERS : []
  ]);
}
