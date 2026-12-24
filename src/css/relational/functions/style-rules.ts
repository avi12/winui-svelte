import type { AtRuleBlock, Block, RuleBlock } from "#src/css/parse/syntax/parser.js";
import { BlockKind } from "#src/css/parse/syntax/parser.js";
import { flattenRule } from "#src/css/relational/selectors/flatten.js";
import type { FlatRule } from "#src/css/relational/selectors/flatten.js";
import { FUNCTION_AT_RULE } from "#src/css/translate/functions/calls/custom-functions.js";

const KEYFRAMES = "keyframes";

// What holds no rule for an element.
function isDefinition(block: AtRuleBlock) {
  return block.name.endsWith(KEYFRAMES) || block.name === FUNCTION_AT_RULE;
}

/** The style rules of a stylesheet that are not nested in another, the ones in its at-rules too. */
export function styleRulesIn(blocks: readonly Block[]) {
  const rules: RuleBlock[] = blocks.flatMap(block => {
    const isRule = block.kind === BlockKind.RULE;
    if (isRule) {
      return [block];
    }

    return isDefinition(block) ? [] : styleRulesIn(block.children ?? []);
  });
  return rules;
}

/** The style rules of a stylesheet with their nesting written out, each with every at-rule around it. */
export function flatRulesIn(blocks: readonly Block[]) {
  const rules: FlatRule[] = blocks.flatMap(block => {
    const isRule = block.kind === BlockKind.RULE;
    if (isRule) {
      return flattenRule({
        rule: block,
        parent: null
      });
    }

    const wrapper = `@${block.name} ${block.prelude}`;
    return isDefinition(block) ? [] : flatRulesIn(block.children ?? []).map(rule => ({
      ...rule,
      wrappers: [wrapper, ...rule.wrappers]
    }));
  });
  return rules;
}
