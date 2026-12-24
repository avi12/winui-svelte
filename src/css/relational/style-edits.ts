import { flattenInPlace, openBraceAfter, selectorsIn } from "./selectors/flatten-in-place.ts";
import { listNeedsMatching, report, resolveSelectorList } from "./selectors/resolve-selector.ts";
import type { Context, ScopeLimit } from "./selectors/resolve-selector.ts";
import type { AtRuleBlock, Block, RuleBlock } from "#src/css/parse/syntax/parser.js";
import { BlockKind } from "#src/css/parse/syntax/parser.js";
import { flattenNestedSelector } from "#src/css/parse/selectors/nesting.js";
import { matchingParenthesis } from "#src/css/parse/syntax/split.js";

/** A change to the component's source: the text from `start` to `end` becomes `text`. */
export interface Edit {
  start: number;
  end: number;
  text: string;
}

const SCOPE_SELECTOR = ":scope";
const NESTING_SELECTOR = "&";
const LIMIT_KEYWORD = "to";

// What an at-rule of these holds is no selector of the component's.
const HOLDS_NO_SELECTORS: ReadonlySet<string> = new Set(["keyframes", "font-face", "property", "page", "font-feature-values", "font-palette-values", "counter-style", "position-try"]);
// Svelte writes what is in a `:global { }` block without the component's scope, so the markup says nothing about it.
const GLOBAL_BLOCK = ":global";

function absolute({ context, offset }: {
  context: Context;
  offset: number;
}) {
  return context.cssStart + offset;
}

function resolverFor({ context, rule, limit }: {
  context: Context;
  rule: RuleBlock;
  limit: ScopeLimit | null;
}) {
  return (selectors: string) => resolveSelectorList({
    context,
    selectors,
    at: absolute({
      context,
      offset: rule.start
    }),
    limit
  });
}

// Whether what is nested in a rule must stand for itself: the markup answers it, or its place in the rule counts.
function isWrittenOut({ rule, selector }: {
  rule: RuleBlock;
  selector: string;
}) {
  const [, ...nested] = selectorsIn({
    rule,
    selector
  });
  const { nestedAtRules } = rule;
  const isAfterAtRule = rule.nested.some(({ start }) => nestedAtRules.some(atRule => atRule.start < start));
  return nested.some(listNeedsMatching) || isAfterAtRule || rule.nested.some(({ isBare }) => isBare === true);
}

// A rule whose nested rules stay where they are: its own selector is replaced by what it resolves to.
function selectorEdit({ context, rule, resolve }: {
  context: Context;
  rule: RuleBlock;
  resolve(selectors: string): string;
}) {
  const written = context.css.slice(rule.start, rule.start + rule.selector.length);
  const text = resolve(rule.selector);
  const isKept = written !== rule.selector || text === rule.selector;
  const start = absolute({
    context,
    offset: rule.start
  });
  return isKept ? [] : [{
    start,
    end: start + rule.selector.length,
    text
  } satisfies Edit];
}

function ruleEdits({ context, rule, selector = rule.selector, limit = null }: {
  context: Context;
  rule: RuleBlock;
  /** The rule's full selector, when it is under the root of an `@scope`. */
  selector?: string;
  limit?: ScopeLimit | null;
}) {
  const resolve = resolverFor({
    context,
    rule,
    limit
  });
  const isInPlace = selector !== rule.selector || isWrittenOut({
    rule,
    selector
  });
  return isInPlace ? flattenInPlace({
    css: context.css,
    cssStart: context.cssStart,
    resolve,
    rule,
    selector
  }) : selectorEdit({
    context,
    rule,
    resolve
  });
}

// `(.card)` or `(.card) to (.limit)`: the text inside the parentheses.
function scopeOf(prelude: string) {
  const text = prelude.trim();
  const isParenthesized = text.startsWith("(");
  if (!isParenthesized) {
    return null;
  }

  const rootEnd = matchingParenthesis({
    text,
    open: 0
  });
  const root = text.slice(1, rootEnd).trim();
  const rest = text.slice(rootEnd + 1).trim();
  const hasLimit = rest.toLowerCase().startsWith(LIMIT_KEYWORD);
  const limitText = rest.slice(LIMIT_KEYWORD.length).trim();
  const limitEnd = hasLimit ? matchingParenthesis({
    text: limitText,
    open: 0
  }) : 0;
  const limit: ScopeLimit | null = hasLimit ? {
    selector: limitText.slice(1, limitEnd).trim()
  } : null;
  const isReadable = root !== "" && (rest === "" || hasLimit);
  return isReadable ? {
    root,
    limit
  } : null;
}

function scopedSelector({ root, selector }: {
  root: string;
  selector: string;
}) {
  return flattenNestedSelector({
    parent: root,
    child: selector.replaceAll(SCOPE_SELECTOR, NESTING_SELECTOR)
  });
}

// An `@scope` is taken away around its rules, each written out under the root.
function scopeEdits({ context, block }: {
  context: Context;
  block: AtRuleBlock;
}) {
  const position = absolute({
    context,
    offset: block.start
  });
  const scope = scopeOf(block.prelude);
  const children = block.children ?? [];
  const rules = children.filter(child => child.kind === BlockKind.RULE);
  const isUnreadable = scope === null || rules.length !== children.length;
  if (isUnreadable) {
    report({
      context,
      message: "@scope must be written @scope (.root) or @scope (.root) to (.limit), and hold style rules only",
      at: position
    });
    return [];
  }

  const end = absolute({
    context,
    offset: block.end
  });
  return [{
    start: position,
    end: absolute({
      context,
      offset: openBraceAfter({
        css: context.css,
        start: block.start
      }) + 1
    }),
    text: ""
  }, ...rules.flatMap(rule => ruleEdits({
    context,
    rule,
    selector: scopedSelector({
      root: scope.root,
      selector: rule.selector
    }),
    limit: scope.limit
  })), {
    start: end - 1,
    end,
    text: ""
  }] satisfies Edit[];
}

// The rules and the @scope blocks, in the other at-rules too.
function units(blocks: readonly Block[]) {
  const found: (RuleBlock | AtRuleBlock)[] = [];
  const pending = [...blocks];
  while (pending.length > 0) {
    const block = pending.shift();
    const isUnit = block?.kind === BlockKind.RULE || block?.name === "scope";
    const isGlobal = block?.kind === BlockKind.RULE && block.selector === GLOBAL_BLOCK;
    if (isGlobal) {
      continue;
    }

    if (isUnit) {
      found.push(block);
    } else if (block !== undefined && !HOLDS_NO_SELECTORS.has(block.name)) {
      pending.unshift(...block.children ?? []);
    }
  }

  return found;
}

/** The edits to the `<style>` that resolve every selector, nested rule and `@scope` the markup decides. */
export function styleEdits({ context, blocks }: {
  context: Context;
  blocks: readonly Block[];
}) {
  return units(blocks).flatMap(unit => (unit.kind === BlockKind.RULE ? ruleEdits({
    context,
    rule: unit
  }) : scopeEdits({
    context,
    block: unit
  })));
}
