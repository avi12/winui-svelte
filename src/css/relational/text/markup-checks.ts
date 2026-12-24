import { declarationOffset } from "#src/css/relational/declaration-ranges.js";
import { type Context, positionOf, report } from "#src/css/relational/selectors/context.js";
import type { TemplateElement } from "#src/css/relational/selectors/template-elements.js";
import { shadowFilter } from "#src/css/translate/text/build/text-shadow.js";
import { type Declaration, SEVERITY_ERROR, SEVERITY_WARNING } from "#src/css/translate/types.js";

// Text properties that hold on some elements only, for a reason the markup shows.

interface Styled {
  context: Context;
  declaration: Declaration;
  /** The elements the declaration's rule styles. */
  elements: readonly TemplateElement[];
}

const KEPT_SPACE = /^(?:pre|pre-wrap)$|(?<![\w-])preserve(?![\w-])/iu;
const KEEPING_PROPERTIES: ReadonlySet<string> = new Set(["white-space", "white-space-collapse"]);
const TEXT_SHADOW = "text-shadow";
// The elements that draw letters and nothing behind them.
const LETTERS_ONLY: ReadonlySet<string> = new Set(["text-block", "rich-text-block", "rich-text-block-overflow", "font-icon", "symbol-icon"]);

function keepsSpaces({ property, value }: Declaration) {
  return KEEPING_PROPERTIES.has(property) && KEPT_SPACE.test(value.trim());
}

function isShadow({ property, value }: Declaration) {
  return property === TEXT_SHADOW && shadowFilter(value) !== null;
}

function placeOf({ context, element }: {
  context: Context;
  element: TemplateElement;
}) {
  const { line } = positionOf({
    source: context.source,
    offset: element.start
  });
  return `<${element.name}> (line ${line})`;
}

// The renderer collapses the spaces between tags before a TextBlock sees them; those of its `text` are kept.
function warnOfCollapsed({ context, declaration, elements }: Styled) {
  const element = elements.find(({ hasText }) => hasText);
  const isWritten = element !== undefined;
  if (isWritten) {
    report({
      context,
      message: `${declaration.property}: ${declaration.value} keeps the spaces and line breaks of a text prop, and the ones between the tags of ${placeOf({
        context,
        element
      })} are collapsed first; write text={...}`,
      at: declarationOffset({
        context,
        declaration
      }),
      severity: SEVERITY_WARNING
    });
  }
}

// WinUI shadows what an element draws, which is its letters only where nothing is behind them.
function refuseBoxes({ context, declaration, elements }: Styled) {
  const element = elements.find(({ tag }) => tag !== null && !LETTERS_ONLY.has(tag));
  const isBox = element !== undefined;
  if (isBox) {
    report({
      context,
      message: `text-shadow: ${placeOf({
        context,
        element
      })} draws more than letters, and WinUI shadows all of it; write text-shadow on the <text-block> inside`,
      at: declarationOffset({
        context,
        declaration
      }),
      severity: SEVERITY_ERROR
    });
  }
}

/** Whether a text declaration holds on some elements only. */
export function dependsOnMarkup(declaration: Declaration) {
  return keepsSpaces(declaration) || isShadow(declaration);
}

/** Reports a text declaration on an element where it does not do what it says. */
export function checkOnMarkup(styled: Styled) {
  if (keepsSpaces(styled.declaration)) {
    warnOfCollapsed(styled);
  }

  if (isShadow(styled.declaration)) {
    refuseBoxes(styled);
  }
}
