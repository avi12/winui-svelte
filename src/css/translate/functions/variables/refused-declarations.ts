import type { LowerOptions } from "#src/css/parse/syntax/reader.js";
import { resolveVariable } from "#src/css/runtime/sheets/resources.js";
import type { ResourceCatalogue } from "#src/css/runtime/sheets/resources.js";
import { computeDeclarations } from "#src/css/translate/engine/cascade.js";
import { buildTimeGroups } from "#src/css/translate/engine/lazy-groups.js";
import { lowerDeclarations } from "#src/css/translate/properties.js";
import { type Declaration, type Keyframes, type Rule, SEVERITY_ERROR } from "#src/css/translate/types.js";
import { expandRule } from "#src/css/translate/functions/keywords/wide-keywords.js";

/** Where a declaration was written, which tells it from the others of its rule. */
export type DeclarationPlace = Declaration["at"];

/**
 * What says which declarations of a rule WinUI cannot take as they are written:
 * a `var()` that is a whole value and names a resource of the right kind can
 * stay one, and any other is refused.
 */
export function refusalsWith({ catalogue, keyframes }: {
  catalogue: ResourceCatalogue;
  keyframes: readonly Keyframes[];
}) {
  const groups = buildTimeGroups();
  const shorthands = new Map(groups.flatMap(group => [...group.shorthands ?? []]));
  return ({ elementType, declarations }: Pick<Rule, "elementType" | "declarations">) => {
    const refused = new Set<DeclarationPlace>();
    const options: LowerOptions = {
      elementType,
      resolveVariable: ({ name, kind }) => resolveVariable({
        catalogue,
        name,
        kind
      }),
      keyframes: {
        find: name => keyframes.findLast(each => each.name === name),
        isComplete: false
      },
      hasStyle: () => true,
      report({ severity, position }) {
        const isError = severity === SEVERITY_ERROR;
        if (isError) {
          refused.add(position);
        }
      }
    };
    lowerDeclarations({
      computed: computeDeclarations({
        matched: [{
          elementType,
          classes: [],
          state: null,
          specificity: 0,
          order: 0,
          resourcesXaml: null,
          declarations: expandRule({
            declarations,
            options,
            shorthands,
            groups
          })
        }],
        inline: []
      }),
      options,
      extraGroups: groups
    });
    return refused;
  };
}
