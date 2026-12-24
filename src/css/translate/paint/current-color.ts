import { onlyCarried } from "#src/css/translate/functions/variables/carried-properties.js";
import { isImplied, joined } from "#src/css/translate/functions/variables/rule-conditions.js";
import type { Translator } from "#src/css/translate/sheet/translator.js";
import { reportDeclarationProblem } from "#src/css/translate/sheet/translator.js";
import type { Declaration, Rule } from "#src/css/translate/types.js";

// `currentcolor` is the `color` of the same element. WinUI has no value that
// means it, so the build writes the color in: each rule that sets `color`
// carries it as a custom property, and `currentcolor` reads that property, so
// it follows the classes, the states and the themes that change the color.

const COLOR = "color";
// A focus ring has WinUI's own color where no rule colors the element
const HAS_OWN_DEFAULT: ReadonlySet<string> = new Set(["outline", "outline-color"]);
const CURRENT_COLOR = "--current-color";
// What an element no rule colors is drawn with: WinUI's own text color.
const REFERENCE = `var(${CURRENT_COLOR}, var(--text-fill-color-primary))`;
const KEYWORD = /"[^"]*"|'[^']*'|(?<![\w-])currentcolor(?![\w(-])/giu;
const UNKNOWN = "currentcolor is the color of the same element, and no rule here sets one on the elements this one styles: set color in this rule, or write the color (var(--text-fill-color-primary) is what WinUI draws text with)";

function withReference(value: string) {
  return value.replaceAll(KEYWORD, word => (/^["']/u.test(word) ? word : REFERENCE));
}

function readsCurrentColor({ property, value }: Declaration) {
  return property !== COLOR && withReference(value) !== value;
}

// Whether a rule colors the elements another one styles, always or under some condition.
function isColoredBy({ rule, coloring }: {
  rule: Rule;
  coloring: Rule;
}) {
  return isImplied({
    rule,
    conditions: coloring
  }) || joined({
    rule,
    conditions: coloring
  }) !== null;
}

// The color a rule sets; `currentcolor` there sets none.
function ownColor(rule: Rule) {
  const color = rule.declarations.findLast(({ property }) => property === COLOR);
  const isUncolored = color === undefined || withReference(color.value) !== color.value;
  return isUncolored ? null : color;
}

function withCarriedColor(rule: Rule) {
  const color = ownColor(rule);
  return color === null ? rule.declarations : [...rule.declarations, onlyCarried({
    declaration: color,
    name: CURRENT_COLOR
  })];
}

/**
 * Makes every `currentcolor` of a sheet a `var()` of the color its element
 * has, for `resolveVariables` to write in; on `color` itself it is `inherit`,
 * as CSS has it. One whose element no rule colors is reported and dropped.
 */
export function resolveCurrentColor(translator: Translator) {
  const { rules } = translator;
  const coloring = rules.filter(rule => ownColor(rule) !== null);
  const isUsed = rules.some(({ declarations }) => declarations.some(readsCurrentColor));
  for (const rule of rules) {
    const isColored = coloring.some(other => isColoredBy({
      rule,
      coloring: other
    }));
    rule.declarations = rule.declarations.flatMap(declaration => {
      const isOwnColor = declaration.property === COLOR && withReference(declaration.value) !== declaration.value;
      if (isOwnColor) {
        return [{
          ...declaration,
          value: "inherit"
        }];
      }

      const isUnknown = !isColored && readsCurrentColor(declaration);
      const isLeft = isUnknown && HAS_OWN_DEFAULT.has(declaration.property);
      if (isLeft) {
        return [declaration];
      }

      if (isUnknown) {
        reportDeclarationProblem({
          translator,
          at: declaration.at,
          message: `${declaration.property}: ${UNKNOWN}`
        });
        return [];
      }

      return [readsCurrentColor(declaration) ? {
        ...declaration,
        value: withReference(declaration.value)
      } : declaration];
    });
    rule.declarations = isUsed ? withCarriedColor(rule) : rule.declarations;
  }
}
