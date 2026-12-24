import { parseLength, parseNumber } from "#src/css/parse/math/values.js";
import type { LowerOptions } from "#src/css/parse/syntax/reader.js";
import { SPACING_UNITS } from "#src/css/translate/text/text-lines-properties.js";
import { type Declaration, type Rule, SEVERITY_ERROR } from "#src/css/translate/types.js";
import { FONT_SIZE, pixelsOfSize } from "./font-size.ts";

/** A `line-height`, a multiple of the font size when it is a bare number. */
const LINE_HEIGHT = "line-height";

/** A `letter-spacing`, which WinUI counts in shares of the font size. */
const LETTER_SPACING = "letter-spacing";

// Around a value whose elements all have a font size of their own from another rule of the component.
const SIZED = /^-winui-sized\((.+)\)$/u;

/** Marks a value whose elements have a font size from another rule: the window multiplies it by that one. */
export function sizedValue(value: string) {
  return `-winui-sized(${value})`;
}

/** Whether a declaration says something in shares of the font size, which a rule must then give. */
export function isSizedByFont({ property, value }: Declaration) {
  const isMultiple = property === LINE_HEIGHT && Boolean(parseNumber(value));
  const isSpacing = property === LETTER_SPACING && parseNumber(value) === null && Boolean(parseLength(value));
  return isMultiple || isSpacing;
}

/** A `line-height` or `letter-spacing` for a font of `pixels`, as the px or the thousandths WinUI takes. */
export function valueForSize({ declaration, pixels }: {
  declaration: Declaration;
  pixels: number;
}) {
  const amount = parseNumber(declaration.value) ?? parseLength(declaration.value) ?? 0;
  const isMultiple = declaration.property === LINE_HEIGHT;
  return isMultiple ? `${amount * pixels}px` : String(Math.round(amount / pixels * SPACING_UNITS));
}

function adviceOn({ property, value }: Declaration) {
  const isMultiple = property === LINE_HEIGHT;
  return isMultiple
    ? `${property} ${value}: a multiple of the font size has no WinUI meaning where no rule gives these elements one in px; write font-size in this rule too, or the height in px`
    : `${property}: expected normal or a unitless number of thousandths of an em, or px beside a font-size in px (WinUI counts the spacing in shares of it), found "${value}"`;
}

// The value for the window: as it is where the rule's own size is in px, worked out where it is a step of the type ramp.
function sizedDeclaration({ declaration, size, report }: {
  declaration: Declaration;
  size: Declaration | undefined;
  report: LowerOptions["report"];
}) {
  const marked = SIZED.exec(declaration.value)?.[1];
  const isMarked = marked !== undefined;
  if (isMarked) {
    return {
      ...declaration,
      value: marked
    };
  }

  const pixels = size === undefined ? null : pixelsOfSize(size.value);
  const isUnsized = isSizedByFont(declaration) && pixels === null;
  if (isUnsized) {
    report({
      severity: SEVERITY_ERROR,
      message: adviceOn(declaration),
      position: declaration.at
    });
  }

  const isWorkedOut = isSizedByFont(declaration) && pixels !== null && parseLength(size?.value ?? "") === null;
  return isWorkedOut ? {
    ...declaration,
    value: valueForSize({
      declaration,
      pixels
    })
  } : declaration;
}

/**
 * Sees that what a rule says in shares of the font size (`line-height: 1.5`,
 * `letter-spacing: 1px`) has one: the rule's own, or one the component's other
 * rules give all its elements (`sizeText` marked those). The window multiplies
 * by the size that wins for the element.
 */
export function sizeDeclarations({ rule, report }: {
  rule: Rule;
  report: LowerOptions["report"];
}) {
  const size = rule.declarations.findLast(({ property }) => property === FONT_SIZE);
  return rule.declarations.map(declaration => sizedDeclaration({
    declaration,
    size,
    report
  }));
}
