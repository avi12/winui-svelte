import { ColorScheme } from "#src/css/translate/types.js";
import type { Translator } from "./translator.ts";
import { reportDeclarationProblem } from "./translator.ts";
import { resolveModernColors } from "#src/css/parse/color/modern-colors.js";
import { evaluateCalc } from "#src/css/parse/math/calc.js";
import { variableEntries } from "#src/css/translate/engine/variables.js";
import { dictionaryWithAliases, entryOf } from "./style-rules.ts";

const SCHEME_WORDS = new Map<ColorScheme, string>([
  [ColorScheme.LIGHT, "light"],
  [ColorScheme.DARK, "dark"],
  [ColorScheme.HIGH_CONTRAST, "forced-colors"]
]);

// A theme dictionary that lacks a key fails the lookup when that theme is in
// use, so every name needs a value outside @media, or one for light and dark both.
function reportIncompleteVariables(translator: Translator) {
  const declarations = Map.groupBy(translator.variables, variable => variable.name);
  for (const [name, variables] of declarations) {
    const schemes = new Set(variables.map(variable => variable.scheme));
    const hasDefault = schemes.has(ColorScheme.DEFAULT);
    const hasBothThemes = schemes.has(ColorScheme.LIGHT) && schemes.has(ColorScheme.DARK);
    const isComplete = hasDefault || hasBothThemes;
    const [first] = variables;
    const isReportable = !isComplete && first !== undefined;
    if (isReportable) {
      const words = [...schemes].map(scheme => SCHEME_WORDS.get(scheme));
      reportDeclarationProblem({
        translator,
        at: first.at,
        message: `${name} is declared for ${words.join(" and ")} only; declare it outside @media too (the default value)`
      });
    }
  }
}

const RELATIVE_COLOR = /\(\s*from\s/iu;

// A relative color whose origin is a custom property is resolved once every
// custom property of the sheet is known (it uses the value outside any @media).
/** Resolves relative colors in the variables. */
export function resolveRelativeColors(translator: Translator) {
  const defaults = translator.variables.filter(variable => variable.scheme === ColorScheme.DEFAULT);
  const lookup = new Map(defaults.map(variable => [variable.name, variable.value]));
  for (const variable of translator.variables) {
    variable.value = resolveModernColors({
      value: variable.value,
      lookup
    });
  }

  for (const rule of translator.rules) {
    for (const declaration of rule.declarations) {
      const isRelative = RELATIVE_COLOR.test(declaration.value);
      if (isRelative) {
        declaration.value = resolveModernColors({
          value: declaration.value,
          lookup
        });
      }
    }
  }
}

const CALC_OF_LENGTHS = /^(?:calc|min|max|clamp)\(.*\dpx/iu;

// A calc(), min(), max() or clamp() of px is a plain length in the
// sheet: the app carries no expression evaluator to fold it at run time.
/** Computes calc() expressions that need no layout. */
export function foldStaticCalc(translator: Translator) {
  for (const rule of translator.rules) {
    for (const declaration of rule.declarations) {
      const isCalcOfLengths = CALC_OF_LENGTHS.test(declaration.value);
      const pixels = isCalcOfLengths ? evaluateCalc(declaration.value) : null;
      const isFolded = pixels !== null;
      if (isFolded) {
        declaration.value = `${pixels}px`;
      }
    }
  }
}

/** Turns the custom properties into resources. */
export function buildVariableResources(translator: Translator) {
  const entries = translator.variables.flatMap(variable => variableEntries({
    variable,
    catalogue: translator.input.resources,
    declared: translator.variables,
    reportProblem: message => reportDeclarationProblem({
      translator,
      at: variable.at,
      message
    })
  }));
  for (const entry of entries) {
    translator.kinds.set(entry.key, entry.kind);
  }

  reportIncompleteVariables(translator);

  const isVariablesMissing = translator.variables.length === 0;
  if (isVariablesMissing) {
    return null;
  }

  return dictionaryWithAliases({
    entries: entries.map(entryOf),
    catalogue: translator.input.resources
  });
}
