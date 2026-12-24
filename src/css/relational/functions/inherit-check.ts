import { parseComplexSelector, splitSelectorList } from "#src/css/parse/selectors/complex-selector.js";
import type { Block } from "#src/css/parse/syntax/parser.js";
import { declarationOffset } from "#src/css/relational/declaration-ranges.js";
import { type Context, report } from "#src/css/relational/selectors/context.js";
import type { FlatRule } from "#src/css/relational/selectors/flatten.js";
import { matches } from "#src/css/relational/selectors/matching/matches.js";
import { UnresolvableSelector } from "#src/css/relational/selectors/unresolvable.js";
import { problemOfInherit } from "#src/css/translate/functions/keywords/wide-keywords.js";
import { flatRulesIn } from "./style-rules.ts";

const INHERIT = "inherit";
const PART = "::";

// The WinUI elements a rule styles by their classes: one that names its type is checked with the rest of the rule.
function tagsOf({ context, rule }: {
  context: Context;
  rule: FlatRule;
}) {
  const tags = new Set<string>();
  for (const selector of splitSelectorList(rule.selector)) {
    const parsed = parseComplexSelector(selector);
    const isByClass = parsed.isValid && !selector.includes(PART) && parsed.compounds.at(-1)?.elementType === null;
    try {
      const found = isByClass ? matches({
        compounds: parsed.compounds,
        elements: context.elements
      }) : new Map();
      for (const { tag } of found.keys()) {
        tags.add(tag ?? "");
      }
    } catch (error) {
      if (!(error instanceof UnresolvableSelector)) {
        throw error;
      }
    }
  }

  return tags;
}

/** Reports `color: inherit` and the like on the controls of the markup whose own style sets the property. */
export function checkInherit({ context, blocks }: {
  context: Context;
  blocks: readonly Block[];
}) {
  for (const rule of flatRulesIn(blocks)) {
    const inheriting = rule.declarations.filter(({ value }) => value.trim().toLowerCase() === INHERIT);
    const tags = inheriting.length === 0 ? [] : tagsOf({
      context,
      rule
    });
    for (const declaration of inheriting) {
      const isInheritable = problemOfInherit({
        property: declaration.property,
        elementType: null
      }) === null;
      const [problem] = isInheritable ? [...tags].flatMap(elementType => problemOfInherit({
        property: declaration.property,
        elementType
      }) ?? []) : [];
      const isRefused = problem !== undefined;
      if (isRefused) {
        report({
          context,
          message: `${declaration.property}: ${INHERIT} has no WinUI meaning (${problem})`,
          at: declarationOffset({
            context,
            declaration
          })
        });
      }
    }
  }
}
