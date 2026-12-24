import type { LowerOptions } from "#src/css/parse/syntax/reader.js";
import { anchoredLonghands } from "#src/css/translate/anchor/anchored/anchored-longhands.js";
import type { PositionTries } from "#src/css/translate/anchor/anchored/anchored-longhands.js";
import type { Expansion } from "#src/css/translate/engine/property-kit.js";
import type { Declaration, Rule } from "#src/css/translate/types.js";
import { checkBorderColors, isBorderSide, withBorderSides, withRoundPixels } from "./border/border-rules.ts";

/** Whether any rule of a sheet has a side of a border with a color or a style of its own. */
export function hasBorderSide(rules: readonly Rule[]) {
  return rules.some(rule => rule.declarations.some(isBorderSide));
}

// Each declaration as it was written, with the longhands it became: they keep its place in the file.
function byDeclaration({ written, longhands }: {
  written: readonly Declaration[];
  longhands: readonly Declaration[];
}) {
  return written.map(declaration => ({
    declaration,
    longhands: longhands.filter(({ at }) => at === declaration.at)
  }));
}

/**
 * The longhands of a rule with what only the rule as a whole can say of its
 * box: the sides of a border, a radius in % of a square, and the lengths and
 * places that are measured from an anchor.
 */
export function boxLonghands({ written, longhands, options, shorthands, hasSides, tries }: {
  /** The rule's declarations as they were before they were expanded. */
  written: readonly Declaration[];
  longhands: readonly Declaration[];
  options: LowerOptions;
  shorthands: ReadonlyMap<string, Expansion>;
  /** Whether the sheet has a side of a border of its own (`hasBorderSide`). */
  hasSides: boolean;
  /** The sheet's `@position-try` rules. */
  tries: PositionTries;
}) {
  const groups = byDeclaration({
    written,
    longhands
  });
  if (!hasSides) {
    checkBorderColors({
      written: groups,
      report: options.report
    });
  }

  return anchoredLonghands({
    longhands: withRoundPixels({
      longhands: hasSides ? groups.flatMap(group => withBorderSides(group.longhands)) : longhands,
      report: options.report
    }),
    options,
    extra: shorthands,
    tries
  });
}
