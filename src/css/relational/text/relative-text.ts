import { parseComplexSelector, splitSelectorList } from "#src/css/parse/selectors/complex-selector.js";
import type { Block } from "#src/css/parse/syntax/parser.js";
import { BlockKind } from "#src/css/parse/syntax/parser.js";
import { declarationsOf, ruleSubjects } from "#src/css/relational/containers/container-rules.js";
import type { RuleSubject } from "#src/css/relational/containers/container-rules.js";
import { removeDeclaration } from "#src/css/relational/declaration-ranges.js";
import type { Context } from "#src/css/relational/selectors/context.js";
import { flattenRule } from "#src/css/relational/selectors/flatten.js";
import type { FlatRule } from "#src/css/relational/selectors/flatten.js";
import { MatchKind } from "#src/css/relational/selectors/matching/formula.js";
import type { Match } from "#src/css/relational/selectors/matching/formula.js";
import { matches } from "#src/css/relational/selectors/matching/matches.js";
import type { TemplateElement } from "#src/css/relational/selectors/template-elements.js";
import type { Edit } from "#src/css/relational/style-edits.js";
import { FONT_SIZE } from "#src/css/translate/text/build/font-size.js";
import { isSizedByFont } from "#src/css/translate/text/build/sized-text.js";
import type { Declaration } from "#src/css/translate/types.js";
import { checkOnMarkup, dependsOnMarkup } from "./markup-checks.ts";
import { isRelativeText, TEXT_SOURCES, textValueOn } from "./text-values.ts";
import type { TextAround } from "./text-values.ts";

// What a text property says about the font size of its element, or about the
// text around it. A window lowers one element at a time and inherits by
// itself, so the build, which has the markup, writes the value in; one the
// component does not decide stays as written, for the translation to refuse
// with what to write.

// The rules, with what is nested written out, in the at-rules too: a value depends on the markup under any query.
function flatRules(blocks: readonly Block[]) {
  const found: FlatRule[] = [];
  const pending = [...blocks];
  while (pending.length > 0) {
    const block = pending.shift();
    const isRule = block?.kind === BlockKind.RULE;
    if (isRule) {
      found.push(
        ...flattenRule({
        rule: block,
        parent: null
      })
      );
    } else {
      pending.unshift(...block?.children ?? []);
    }
  }

  return found;
}

// Whether an element is styled for sure, or in one of its states; an expression that sets its class only may give it this one.
function isSure(match: Match) {
  const isInState = match.kind === MatchKind.WHEN && match.alternatives.flat().every(({ tests }) => tests.every(({ isClass }) => !isClass));
  return match.kind === MatchKind.YES || isInState;
}

function elementsOf({ context, selectors }: {
  context: Context;
  selectors: string;
}) {
  const found = splitSelectorList(selectors).flatMap(selector => {
    const parsed = parseComplexSelector(selector);
    return parsed.isValid ? [...matches({
      compounds: parsed.compounds,
      elements: context.elements
    })] : [];
  });
  const sure = found.filter(([, match]) => isSure(match));
  return (sure.length > 0 ? sure : found).map(([element]) => element);
}

function textOf({ subjects, element }: {
  subjects: readonly RuleSubject[];
  element: TemplateElement;
}) {
  function declared({ of, properties }: {
    of: TemplateElement;
    properties: readonly string[];
  }) {
    return declarationsOf({
      subjects,
      element: of
    }).findLast(({ property }) => properties.includes(property)) ?? null;
  }

  return {
    own: properties => declared({
      of: element,
      properties
    }),
    around(properties) {
      for (let ancestor = element.parent; ancestor !== null; ancestor = ancestor.parent) {
        const found = declared({
          of: ancestor,
          properties
        });
        const isFound = found !== null;
        if (isFound) {
          return found;
        }
      }

      return null;
    }
  } satisfies TextAround;
}

// Every element the rule styles must come to the same value: the rule then says it.
function valueOn({ declaration, elements, subjects }: {
  declaration: Declaration;
  elements: readonly TemplateElement[];
  subjects: readonly RuleSubject[];
}) {
  const values = new Set(elements.map(element => textValueOn({
    declaration,
    text: textOf({
      subjects,
      element
    })
  })));
  const [value = null] = values;
  return values.size === 1 ? value : null;
}

// The declaration written again with its value, in its place.
function valueEdit({ context, declaration, value }: {
  context: Context;
  declaration: Declaration;
  value: string;
}) {
  declaration.value = value;
  return {
    ...removeDeclaration({
      context,
      declaration
    }),
    text: `${declaration.property}: ${value}${declaration.isImportant ? " !important" : ""};`
  } satisfies Edit;
}

/**
 * The edits that write in the values the markup decides: `line-height` as a
 * number and `letter-spacing` in px (by the font size of the elements),
 * `font-size: larger`, `font-weight: bolder` and `text-align: match-parent`
 * (by what a rule gives the elements around them).
 */
export function textValueEdits({ context, blocks }: {
  context: Context;
  blocks: readonly Block[];
}) {
  const flat = flatRules(blocks);
  const isAsked = flat.some(({ declarations }) => declarations.some(declaration => isRelativeText(declaration) || dependsOnMarkup(declaration)));
  if (!isAsked) {
    return [];
  }

  const subjects = ruleSubjects({
    // What a rule's own selector gets wrong is reported where it is resolved.
    context: {
      ...context,
      diagnostics: []
    },
    blocks,
    members: TEXT_SOURCES
  });
  return flat.flatMap(({ selector, declarations }) => {
    const hasSize = declarations.some(({ property }) => property === FONT_SIZE);
    return declarations.flatMap(declaration => {
      const elements = elementsOf({
        context,
        selectors: selector
      });
      checkOnMarkup({
        context,
        declaration,
        elements
      });
      const isSettled = !isRelativeText(declaration) || (hasSize && isSizedByFont(declaration));
      const value = isSettled ? null : valueOn({
        declaration,
        elements,
        subjects
      });
      return value === null ? [] : [valueEdit({
        context,
        declaration,
        value
      })];
    });
  });
}
