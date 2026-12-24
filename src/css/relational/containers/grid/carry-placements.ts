import type { Run } from "#src/css/relational/containers/container-run.js";
import { addLine, take } from "#src/css/relational/containers/container-run.js";
import type { TemplateElement } from "#src/css/relational/selectors/template-elements.js";
import type { Declaration } from "#src/css/translate/types.js";
import { PLACEMENT_MEMBERS } from "./grid-placement.ts";
import { TEMPLATE_MEMBERS } from "./grid-template-facts.ts";

const MEMBERS = new Set([...TEMPLATE_MEMBERS, ...PLACEMENT_MEMBERS]);

// The elements a declaration still styles though another of its elements had it lowered.
function leftBehind(run: Run) {
  return new Set([...run.reach].flatMap(([declaration, reached]) => {
    const taken = run.taken.get(declaration);
    const isPartly = MEMBERS.has(declaration.property) && taken !== undefined && taken.size < reached.size;
    return isPartly ? [...reached].filter(element => !taken.has(element)) : [];
  }));
}

/**
 * A rule can place a child of a resolved grid and one of a plain grid with the
 * same declaration. The declaration must leave the rule for the first, so the
 * second is given what its rules say in a class of its own.
 */
export function carryPlacements({ run, declarationsOf }: {
  run: Run;
  declarationsOf(element: TemplateElement): readonly Declaration[];
}) {
  let elements = leftBehind(run);
  while (elements.size > 0) {
    for (const element of elements) {
      for (const declaration of declarationsOf(element).filter(({ property }) => MEMBERS.has(property))) {
        addLine({
          run,
          element,
          line: `${declaration.property}: ${declaration.value}${declaration.isImportant ? " !important" : ""}`
        });
        take({
          run,
          declaration,
          element
        });
      }
    }

    elements = leftBehind(run);
  }
}
