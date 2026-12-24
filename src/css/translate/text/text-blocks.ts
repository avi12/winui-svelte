import type { AtRuleBlock, Block, RuleBlock } from "#src/css/parse/syntax/parser.js";
import { BlockKind } from "#src/css/parse/syntax/parser.js";
import { withAccentResources } from "./accent/accent-color.ts";
import { withOwnColor } from "./build/decoration.ts";
import { withTextShadow } from "./build/text-shadow.ts";

function preparedRule(rule: RuleBlock) {
  const { declarations, nestedAtRules } = withAccentResources(rule);
  const nested: RuleBlock[] = rule.nested.map(preparedRule);
  const atRules: AtRuleBlock[] = nestedAtRules.map(preparedAtRule);
  return {
    ...rule,
    declarations: withTextShadow(declarations).map(withOwnColor),
    nested,
    nestedAtRules: atRules
  } satisfies RuleBlock;
}

function preparedAtRule(block: AtRuleBlock) {
  const children: Block[] | undefined = block.children?.map(preparedBlock);
  return {
    ...block,
    children: children ?? null
  } satisfies AtRuleBlock;
}

function preparedBlock(block: Block) {
  const isRule = block.kind === BlockKind.RULE;
  if (isRule) {
    return preparedRule(block);
  }

  const atRule: AtRuleBlock = preparedAtRule(block);
  return atRule;
}

/**
 * The blocks of a stylesheet with what a text property says about more than its
 * own declaration written out: an `accent-color` is resources for each theme, a
 * `text-shadow` a filter before the rule's own, and a decoration in
 * `currentcolor` one in the color WinUI draws it in.
 */
export function prepareText(blocks: readonly Block[]) {
  return blocks.map(preparedBlock);
}
