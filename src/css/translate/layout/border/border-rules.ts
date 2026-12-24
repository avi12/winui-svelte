import { CORNERS, SIDES } from "#src/css/translate/layout/box-properties.js";
import type { LowerOptions } from "#src/css/parse/syntax/reader.js";
import { parseLength, parsePercent, splitWords } from "#src/css/parse/math/values.js";
import { type Declaration, SEVERITY_ERROR } from "#src/css/translate/types.js";
import { colorMember, styleMember } from "./border-side-properties.ts";

// What a border says that only the whole rule, or the whole sheet, can answer.
// It runs in the build, on longhands.

const COLOR = "border-color";
const STYLE = "border-style";
const SIDE_LINE = /^border-(?:(?:top|right|bottom|left)|(?:inline|block)(?:-start|-end)?)-(?:color|style)$/u;

/** Whether a declaration, as written, gives one side of a border a color or a style of its own. */
export function isBorderSide({ property, value }: Declaration) {
  const isWhole = property === COLOR || property === STYLE;
  return isWhole ? new Set(splitWords(value)).size > 1 : SIDE_LINE.test(property);
}

// The sides the longhands of one declaration are about: the ones it gives a width, or all of them.
function sidesOf(longhands: readonly Declaration[]) {
  const sized = SIDES.filter(side => longhands.some(({ property }) => property === `border-${side}-width`));
  return sized.length === 0 ? [...SIDES] : sized;
}

/**
 * The longhands of one declaration with what it says of the whole border said
 * of each side too, for a sheet that has a side of its own somewhere: the
 * cascade then settles each side by itself.
 */
export function withBorderSides(longhands: readonly Declaration[]) {
  const sides = sidesOf(longhands);
  return longhands.flatMap(declaration => {
    const memberOf = new Map([[COLOR, colorMember], [STYLE, styleMember]]).get(declaration.property);
    return memberOf === undefined ? [declaration] : [
      declaration,
      ...sides.map(side => ({
        ...declaration,
        property: memberOf(side)
      }))
    ];
  });
}

interface Drawn {
  readonly value: string;
  readonly declaration: Declaration;
}

/**
 * Reports a rule whose border shorthands color its sides differently
 * (`border: 1px solid gray; border-bottom: 2px solid red`): the one BorderBrush
 * would be the last color on every side.
 */
export function checkBorderColors({ written, report }: {
  /** Each declaration of the rule as it was written, with its longhands. */
  written: readonly {
    readonly declaration: Declaration;
    readonly longhands: readonly Declaration[];
  }[];
  report: LowerOptions["report"];
}) {
  const colors = new Map<string, Drawn>();
  const widths = new Map<string, string>();
  for (const { declaration, longhands } of written) {
    const color = longhands.find(({ property }) => property === COLOR)?.value;
    for (const side of sidesOf(longhands)) {
      const width = longhands.find(({ property }) => property === `border-${side}-width`)?.value;
      if (width !== undefined) {
        widths.set(side, width);
      }

      if (color !== undefined) {
        colors.set(side, {
          value: color,
          declaration
        });
      }
    }
  }

  const drawn = [...colors].filter(([side]) => parseLength(widths.get(side) ?? "") !== 0).map(([, color]) => color);
  const [first] = drawn;
  const other = drawn.find(({ value }) => value !== first?.value);
  const isMixed = first !== undefined && other !== undefined;
  if (isMixed) {
    // The one written later is the one that would win on every side
    const later = written.findLast(({ declaration }) => declaration === first.declaration || declaration === other.declaration)?.declaration ?? other.declaration;
    report({
      severity: SEVERITY_ERROR,
      message: `${later.property}: ${later.value} has no WinUI meaning beside a side of another color (WinUI has one BorderBrush for the sides that are drawn; give the other side to a <border> of its own around or inside this one)`,
      position: later.at
    });
  }
}

function pixelsIn({ declarations, property }: {
  declarations: readonly Declaration[];
  property: string;
}) {
  return parseLength(declarations.findLast(declaration => declaration.property === property)?.value ?? "");
}

const RADII = CORNERS.map(corner => `border-${corner}-radius`);

/**
 * A corner radius in % as the px it is on an element whose rule gives it a
 * width and a height that are the same: on any other the corner is an ellipse,
 * or not known, which is an error.
 */
export function withRoundPixels({ longhands, report }: {
  longhands: readonly Declaration[];
  report: LowerOptions["report"];
}) {
  const width = pixelsIn({
    declarations: longhands,
    property: "width"
  });
  const height = pixelsIn({
    declarations: longhands,
    property: "height"
  });
  const isSquare = width !== null && width === height;
  const reported = new Set<Declaration["at"]>();
  return longhands.flatMap(declaration => {
    const fraction = RADII.includes(declaration.property) ? parsePercent(declaration.value) : null;
    if (fraction === null) {
      return [declaration];
    }

    if (isSquare) {
      return [{
        ...declaration,
        value: `${fraction * width}px`
      }];
    }

    const isFirst = !reported.has(declaration.at);
    if (isFirst) {
      reported.add(declaration.at);
      report({
        severity: SEVERITY_ERROR,
        message: `${declaration.property}: ${declaration.value} has no WinUI meaning here (a CornerRadius is a circle in px: give the same rule a width and a height in px that are equal, or write the radius in px)`,
        position: declaration.at
      });
    }

    return [];
  });
}
