import type { Block, RuleBlock } from "#src/css/parse/syntax/parser.js";
import { parseComplexSelector, splitSelectorList } from "#src/css/parse/selectors/complex-selector.js";
import { removeDeclaration } from "#src/css/relational/declaration-ranges.js";
import { type Context, generatedName, give, report } from "#src/css/relational/selectors/context.js";
import { flattenRule } from "#src/css/relational/selectors/flatten.js";
import type { FlatRule } from "#src/css/relational/selectors/flatten.js";
import { MatchKind } from "#src/css/relational/selectors/matching/formula.js";
import { matches } from "#src/css/relational/selectors/matching/matches.js";
import { resolveSelectorList } from "#src/css/relational/selectors/resolve-selector.js";
import type { TemplateElement } from "#src/css/relational/selectors/template-elements.js";
import { UnresolvableSelector } from "#src/css/relational/selectors/unresolvable.js";
import type { Edit } from "#src/css/relational/style-edits.js";
import { customFunction, expandCustomFunctions, functionBlocks } from "#src/css/translate/functions/calls/custom-functions.js";
import type { CustomFunction } from "#src/css/translate/functions/calls/custom-functions.js";
import { UnreadableValue } from "#src/css/translate/functions/unreadable-value.js";
import type { Declaration } from "#src/css/translate/types.js";
import { hasElementFunction, valueFor } from "./element-functions.ts";
import { styleRulesIn } from "./style-rules.ts";

// A declaration whose value is another one on each element is taken out of its
// rule and written once for each value, in a rule with the same selector for
// the elements that have it.

const CUSTOM_CALL = /(?<![\w-])--[\w-]+\(/u;
const PART = "::";

// The functions of the stylesheet that can be read; the translation reports the others.
function readableFunctions({ context, blocks }: {
  context: Context;
  blocks: readonly Block[];
}) {
  const functions = new Map<string, CustomFunction>();
  for (const block of functionBlocks(blocks)) {
    try {
      const read = customFunction({
        block,
        css: context.css
      });
      functions.set(read.name, read);
    } catch (error) {
      if (!(error instanceof UnreadableValue)) {
        throw error;
      }
    }
  }

  return functions;
}

// The value with its custom functions written in where one of them asks about the element.
function askingValue({ value, functions }: {
  value: string;
  functions: ReadonlyMap<string, CustomFunction>;
}) {
  const isDirect = hasElementFunction(value);
  const isCall = functions.size > 0 && CUSTOM_CALL.test(value);
  if (!isCall) {
    return isDirect ? value : null;
  }

  try {
    const expanded = expandCustomFunctions({
      value,
      functions
    });
    return hasElementFunction(expanded) ? expanded : null;
  } catch (error) {
    if (!(error instanceof UnreadableValue)) {
      throw error;
    }

    return isDirect ? value : null;
  }
}

// The elements a rule may style: the ones the window decides about are among them.
function subjectsOf({ context, selectors }: {
  context: Context;
  selectors: string;
}) {
  const subjects = new Set<TemplateElement>();
  for (const selector of splitSelectorList(selectors)) {
    const parsed = parseComplexSelector(selector);
    const matched = parsed.isValid ? matches({
      compounds: parsed.compounds,
      elements: context.elements
    }) : new Map<TemplateElement, never>();
    for (const [element, match] of matched) {
      if (match.kind === MatchKind.MAYBE) {
        throw new UnresolvableSelector(match.reason);
      }

      subjects.add(element);
    }
  }

  return subjects;
}

// The selector for the elements of a generated class alone, with the specificity it had.
function narrowed({ selectors, name }: {
  selectors: string;
  name: string;
}) {
  return splitSelectorList(selectors).map(selector => {
    const part = selector.indexOf(PART);
    const end = part === -1 ? selector.length : part;
    return `${selector.slice(0, end)}:where(.${name})${selector.slice(end)}`;
  }).join(", ");
}

// A rule as CSS text, inside the at-rules it was written in.
function ruleText({ selector, declarations, wrappers }: FlatRule) {
  const body = declarations.map(({ property, value, isImportant }) => `${property}: ${value}${isImportant ? " !important" : ""};`).join(" ");
  let text = `${selector} { ${body} }`;
  for (const wrapper of wrappers.toReversed()) {
    text = `${wrapper} { ${text} }`;
  }

  return text;
}

interface Asking {
  declaration: Declaration;
  value: string;
}

// One rule for each set of values the elements have.
function rulesFor({ context, flat, asking, at }: {
  context: Context;
  flat: FlatRule;
  asking: readonly Asking[];
  at: number;
}) {
  const selectors = resolveSelectorList({
    context,
    selectors: flat.selector,
    at
  });
  const written = new Map<string, string>();
  for (const element of subjectsOf({
    context,
    selectors: flat.selector
  })) {
    const declarations = asking.map(({ declaration, value }) => ({
      ...declaration,
      value: valueFor({
        element,
        value
      })
    } satisfies Declaration));
    const key = `${flat.wrappers.join()}|${flat.selector}|${declarations.map(({ property, value }) => `${property}:${value}`).join(";")}`;
    const name = generatedName({
      context,
      key
    });
    give({
      context,
      element,
      name
    });
    written.set(
      name, ruleText({
      ...flat,
      declarations,
      selector: narrowed({
        selectors,
        name
      })
    })
    );
  }

  return [...written.values()].join(" ");
}

function ruleEdits({ context, rule, functions }: {
  context: Context;
  rule: RuleBlock;
  functions: ReadonlyMap<string, CustomFunction>;
}) {
  const edits: Edit[] = [];
  const added: string[] = [];
  const start = context.cssStart + rule.start;
  for (const flat of flattenRule({
    rule,
    parent: null
  })) {
    const asking = flat.declarations.flatMap(declaration => {
      const value = askingValue({
        value: declaration.value,
        functions
      });
      return value === null ? [] : [{
        declaration,
        value
      } satisfies Asking];
    });
    const isPlain = asking.length === 0;
    if (isPlain) {
      continue;
    }

    try {
      added.push(
        rulesFor({
          context,
          flat,
          asking,
          at: start
        })
      );
    } catch (error) {
      if (!(error instanceof UnresolvableSelector)) {
        throw error;
      }

      report({
        context,
        message: `${asking[0]?.declaration.property ?? ""}: ${error.message}`,
        at: start
      });
      continue;
    }

    for (const { declaration } of asking) {
      edits.push(
        removeDeclaration({
          context,
          declaration
        })
      );
    }
  }

  const end = context.cssStart + rule.end;
  return added.length === 0 ? edits : [...edits, {
    start: end,
    end,
    text: ` ${added.join(" ")}`
  } satisfies Edit];
}

/**
 * The edits that give each element its own `sibling-index()`, `sibling-count()`
 * and `attr()`: the markup says how many siblings an element has and what its
 * attributes are.
 */
export function elementValueEdits({ context, blocks }: {
  context: Context;
  blocks: readonly Block[];
}) {
  const functions = readableFunctions({
    context,
    blocks
  });
  return styleRulesIn(blocks).flatMap(rule => ruleEdits({
    context,
    rule,
    functions
  }));
}
