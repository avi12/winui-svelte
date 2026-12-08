import { computeDeclarations, matchingRules, resolveBuiltVariable } from "#src/css/translate/engine/cascade.js";
import { loadWinuiCatalogue } from "#src/css/translate/engine/catalogue.js";
import { lowerDeclarations } from "#src/css/translate/properties.js";
import { errorsOf, formatDiagnostic, translateStyleSheet } from "#src/css/translate/translate.js";

export const resources = loadWinuiCatalogue();

export function translate({ css, map }: {
  css: string;
  map?: { mappings: string };
}) {
  return translateStyleSheet({
    file: "card.svelte",
    css,
    map,
    resources
  });
}

export function errors(css: string) {
  return errorsOf(translate({ css })).map(formatDiagnostic);
}

// The cascade.

export function stylesFor({ css, facts, inline = "" }: {
  css: string;
  facts: {
    elementType: string;
    classes: string[];
    states?: string[];
  };
  inline?: unknown;
}) {
  const { sheet } = translate({ css });
  const ranked = sheet.rules.map(rule => ({
    rule,
    id: String(rule.order),
    rank: rule.order
  }));
  const matched = matchingRules({
    rules: ranked,
    facts: {
      elementType: facts.elementType,
      classes: new Set(facts.classes),
      states: new Set(facts.states?.flatMap(state => (state === "hover" ? ["hover" as const] : [])) ?? [])
    }
  });
  const inlineRule = translate({ css: `.i { ${inline} }` }).sheet.rules[0]?.declarations ?? [];
  const lowered = lowerDeclarations({
    computed: computeDeclarations({
      matched,
      inline: inlineRule
    }),
    options: {
      elementType: facts.elementType,
      resolveVariable: resolveBuiltVariable,
      hasStyle: () => true,
      report() {}
    }
  });
  return lowered.setters.map(entry => [entry.property, entry.kind === "setter" ? entry.value : entry.xaml]);
}
