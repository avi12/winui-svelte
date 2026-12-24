import type { ConditionTerm } from "#src/css/conditions/condition-tree.js";
import type { AtRuleBlock, Block, RuleBlock } from "#src/css/parse/syntax/parser.js";
import { BlockKind } from "#src/css/parse/syntax/parser.js";
import type { Declaration } from "#src/css/translate/types.js";
import { resolveConditions, TestName } from "./conditional-values.ts";
import { customFunction, expandCustomFunctions, FUNCTION_AT_RULE, functionBlocks } from "./custom-functions.ts";
import type { CustomFunction } from "./custom-functions.ts";
import { mayOverlap } from "#src/css/translate/functions/overlaps.js";
import { NOTHING, UnreadableValue } from "#src/css/translate/functions/unreadable-value.js";
import { isWideKeyword } from "#src/css/translate/functions/keywords/wide-keywords.js";

// Custom functions and `if()`, turned into the CSS they stand for before the
// rules are read: a call is its result, and an `if(media(...))` is a value for
// the rule and an `@media` in it with the other one.

const NESTING_SELECTOR = "&";
const MEDIA = "media";
const KEYFRAMES = "keyframes";
const UNSET = "unset";
const CUSTOM_PROPERTY = "--";
const MEDIA_CONDITION = /^(?:\(|not\b|only\b|(?:all|screen|print|speech)\b)/iu;

const SUPPORTS_CONDITION = /^(?:\(|not\b|[\w-]+\()/iu;

/** Whether an `@supports` condition holds; null for text that is none. */
type Supports = (condition: string) => boolean | null;

/** Reports a problem with something written at a place in the stylesheet. */
type ReportProblem = (input: {
  message: string;
  at: Declaration["at"];
}) => void;

interface Expansion {
  functions: ReadonlyMap<string, CustomFunction>;
  supports: Supports;
  report: ReportProblem;
}

/** One value a declaration has, and the media queries it has it under (none for the plain one). */
interface Variant {
  queries: readonly string[];
  value: string;
}

function mediaQueryOf(text: string) {
  return MEDIA_CONDITION.test(text) ? text : `(${text})`;
}

// The values of a declaration, each one winning over the ones before it where its queries hold.
function variantsOf({ value, known, supports }: {
  value: string;
  known: ReadonlyMap<string, boolean>;
  supports: Supports;
}) {
  function decide(test: ConditionTerm) {
    const isSupports = test.name === TestName.SUPPORTS;
    if (isSupports) {
      return supports(SUPPORTS_CONDITION.test(test.text) ? test.text : `(${test.text})`);
    }

    return test.name === TestName.MEDIA ? known.get(mediaQueryOf(test.text)) ?? null : null;
  }


  const resolved = resolveConditions({
    value,
    decide
  });
  const open = resolved.pending.find(({ name }) => name === TestName.MEDIA);
  const isSettled = open === undefined;
  if (isSettled) {
    return [{
      queries: [],
      value: resolved.value
    }];
  }

  const query = mediaQueryOf(open.text);
  const without: Variant[] = variantsOf({
    value: resolved.value,
    known: new Map([...known, [query, false]]),
    supports
  });
  const within: Variant[] = variantsOf({
    value: resolved.value,
    known: new Map([...known, [query, true]]),
    supports
  });
  return [...without, ...within.map(variant => ({
    queries: [query, ...variant.queries],
    value: variant.value
  }))];
}

function ruleInside({ declarations, at }: {
  declarations: Declaration[];
  at: Declaration["at"];
}) {
  return {
    kind: BlockKind.RULE,
    selector: NESTING_SELECTOR,
    at,
    start: 0,
    end: 0,
    declarations,
    nested: [],
    nestedAtRules: []
  } satisfies RuleBlock;
}

function mediaAround({ queries, rule }: {
  queries: readonly string[];
  rule: RuleBlock;
}) {
  let inner: Block = rule;
  for (const query of queries.toReversed()) {
    inner = {
      kind: BlockKind.AT_RULE,
      name: MEDIA,
      prelude: query,
      at: rule.at,
      start: 0,
      end: 0,
      children: [inner]
    } satisfies AtRuleBlock;
  }

  return inner.kind === BlockKind.AT_RULE ? [inner] : [];
}

// A declaration whose value comes to nothing is `unset`, and a custom property is then not declared.
function withValue({ declaration, value }: {
  declaration: Declaration;
  value: string;
}) {
  const isNothing = value.includes(NOTHING);
  const isCustomProperty = declaration.property.startsWith(CUSTOM_PROPERTY);
  if (!isNothing) {
    return [{
      ...declaration,
      value
    } satisfies Declaration];
  }

  return isCustomProperty ? [] : [{
    ...declaration,
    value: UNSET
  } satisfies Declaration];
}

function expandedDeclaration({ declaration, expansion }: {
  declaration: Declaration;
  expansion: Expansion;
}) {
  try {
    const variants: Variant[] = variantsOf({
      value: expandCustomFunctions({
        value: declaration.value,
        functions: expansion.functions
      }),
      known: new Map(),
      supports: expansion.supports
    });
    return variants.map(({ queries, value }) => ({
      queries,
      declarations: withValue({
        declaration,
        value
      })
    }));
  } catch (error) {
    if (!(error instanceof UnreadableValue)) {
      throw error;
    }

    expansion.report({
      message: `${declaration.property}: ${error.message}`,
      at: declaration.at
    });
    return [];
  }
}

// The declarations after a conditional one are written after it again under its query: they win over it there too.
function reasserted({ declaration, later }: {
  declaration: Declaration;
  later: readonly Declaration[];
}) {
  const isCustomProperty = declaration.property.startsWith(CUSTOM_PROPERTY);
  return later.filter(({ property }) => (isCustomProperty ? property === declaration.property : !property.startsWith(CUSTOM_PROPERTY) && mayOverlap({
    first: declaration.property,
    second: property
  })));
}

function expandedRule({ rule, expansion }: {
  rule: RuleBlock;
  expansion: Expansion;
}) {
  const expanded = rule.declarations.map(declaration => ({
    declaration,
    variants: expandedDeclaration({
      declaration,
      expansion
    })
  }));
  const bases = expanded.map(({ variants }) => variants.filter(({ queries }) => queries.length === 0).flatMap(({ declarations }) => declarations));
  const conditional = expanded.flatMap(({ declaration, variants }, index) => variants
    .filter(({ queries }) => queries.length > 0)
    .flatMap(({ queries, declarations }) => mediaAround({
      queries,
      rule: ruleInside({
        at: declaration.at,
        declarations: [...declarations, ...reasserted({
          declaration,
          later: bases.slice(index + 1).flat()
        })]
      })
    })));
  const nestedAtRules: AtRuleBlock[] = rule.nestedAtRules.map(block => expandedAtRule({
    block,
    expansion
  }));
  const nested: RuleBlock[] = rule.nested.map(child => expandedRule({
    rule: child,
    expansion
  }));
  return {
    ...rule,
    declarations: bases.flat(),
    nested,
    nestedAtRules: [...conditional, ...nestedAtRules]
  } satisfies RuleBlock;
}

// A keyframe holds one value: it cannot depend on the window.
function keyframe({ rule, expansion }: {
  rule: RuleBlock;
  expansion: Expansion;
}) {
  const expanded = expandedRule({
    rule,
    expansion
  });
  for (const block of expanded.nestedAtRules) {
    expansion.report({
      message: "if(media()) in @keyframes has no WinUI meaning (an animation is built once: write two @keyframes, and choose between their names in the rule)",
      at: block.at
    });
  }

  const keywords = expanded.declarations.filter(isWideKeyword);
  for (const { property, value, at } of keywords) {
    expansion.report({
      message: `${property}: ${value} in @keyframes has no WinUI meaning (a keyframe holds the value to move to, and the keyword stands for none: write the value)`,
      at
    });
  }

  return {
    ...expanded,
    declarations: expanded.declarations.filter(declaration => !keywords.includes(declaration)),
    nestedAtRules: []
  } satisfies RuleBlock;
}

function expandedAtRule({ block, expansion }: {
  block: AtRuleBlock;
  expansion: Expansion;
}) {
  const isKeyframes = block.name === KEYFRAMES;
  const children: Block[] = (block.children ?? []).filter(child => child.kind === BlockKind.RULE || child.name !== FUNCTION_AT_RULE).map(child => {
    const isRule = child.kind === BlockKind.RULE;
    if (!isRule) {
      return expandedAtRule({
        block: child,
        expansion
      });
    }

    return isKeyframes ? keyframe({
      rule: child,
      expansion
    }) : expandedRule({
      rule: child,
      expansion
    });
  });
  return {
    ...block,
    children: block.children === null ? null : children
  } satisfies AtRuleBlock;
}

function declaredFunctions({ blocks, css, shared, report }: {
  blocks: readonly Block[];
  css: string;
  shared: ReadonlyMap<string, CustomFunction>;
  report: ReportProblem;
}) {
  const functions = new Map(shared);
  for (const block of functionBlocks(blocks)) {
    try {
      const declared = customFunction({
        block,
        css
      });
      functions.set(declared.name, declared);
    } catch (error) {
      if (!(error instanceof UnreadableValue)) {
        throw error;
      }

      report({
        message: error.message,
        at: block.at
      });
    }
  }

  return functions;
}

/**
 * The blocks of a stylesheet with its `@function`s taken out, their calls
 * replaced by their results, and every `if()` of a media query or an
 * `@supports` condition written as the rules it means. An `if()` of a style
 * query keeps that test, which `resolveVariables` answers.
 */
export function expandFunctions({ blocks, css, shared, supports, report }: {
  blocks: readonly Block[];
  /** The custom functions of the stylesheets it is used with. */
  shared: ReadonlyMap<string, CustomFunction>;
  /** The text the blocks were read from. */
  css: string;
  supports: Supports;
  report: ReportProblem;
}) {
  const functions = declaredFunctions({
    blocks,
    css,
    shared,
    report
  });
  const expansion: Expansion = {
    functions,
    supports,
    report
  };
  const sheet = expandedAtRule({
    block: {
      kind: BlockKind.AT_RULE,
      name: "",
      prelude: "",
      at: {
        line: 1,
        column: 1
      },
      start: 0,
      end: css.length,
      children: [...blocks]
    },
    expansion
  });
  return {
    blocks: sheet.children ?? [],
    functions
  };
}
