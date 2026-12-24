import { provideLayerOrder } from "#src/css/runtime/runtime.js";
import { rankedLayers } from "#src/css/translate/engine/layers.js";
import type { PropertyGroup } from "#src/css/translate/engine/property-kit.js";
import type { Rule, StyleSheetData } from "#src/css/translate/types.js";

// The cascade layers of a window: a layer of one name is one layer in every
// sheet, and its place is where a sheet first names it, as in a document.

// The place among all layers of a rule whose place is known among its sheet's. The build puts the `!important`
// declarations of a layer in rules of their own, counted from the other end, with 0 for the ones in no layer.
function placeOf({ rule, own, all }: {
  rule: Rule;
  own: readonly string[];
  all: readonly string[];
}) {
  const { layer = 0, declarations } = rule;
  const isImportant = declarations.some(declaration => declaration.isImportant);
  const isUnlayered = isImportant && layer === 0;
  if (isUnlayered) {
    return 0;
  }

  const place = all.indexOf(own[isImportant ? own.length - layer : layer] ?? "");
  return isImportant ? all.length - place : place;
}

/** The rules of each sheet, with the layers of all of them in one order. */
export function layeredRules(sheets: readonly StyleSheetData[]) {
  const all = rankedLayers({ names: [...new Set(sheets.flatMap(({ layers = [] }) => layers))] });
  return sheets.map(({ rules, layers }) => {
    const isLayered = layers !== undefined;
    if (!isLayered) {
      return rules;
    }

    const own = rankedLayers({ names: layers });
    return rules.map(rule => (rule.layer === undefined ? rule : {
      ...rule,
      layer: placeOf({
        rule,
        own,
        all
      })
    } satisfies Rule));
  });
}

/**
 * Gives the runtime the one order of the layers of every sheet. It adds no
 * property: a sheet with an `@layer` imports it.
 */
export function layerGroups() {
  provideLayerOrder(layeredRules);
  return [] satisfies PropertyGroup[];
}
