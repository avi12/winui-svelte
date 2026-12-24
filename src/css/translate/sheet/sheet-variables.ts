import { ColorScheme } from "#src/css/translate/types.js";
import type { Translator } from "./translator.ts";
import { reportDeclarationProblem } from "./translator.ts";
import { isCircular } from "#src/css/translate/functions/variables/references.js";
import { resourceNameOf } from "#src/css/runtime/sheets/resources.js";
import { variableEntries } from "#src/css/translate/engine/variables.js";
import { dictionaryWithAliases, entryOf } from "./style-rules.ts";

const SCHEME_WORDS = new Map<ColorScheme, string>([
  [ColorScheme.LIGHT, "light"],
  [ColorScheme.DARK, "dark"],
  [ColorScheme.HIGH_CONTRAST, "forced-colors"]
]);

// A theme dictionary that lacks a key fails the lookup when that theme is in
// use, so every name needs a value outside @media, or one for light and dark both.
function reportIncompleteVariables({ translator, variables, isResource }: {
  translator: Translator;
  variables: Translator["variables"];
  isResource(name: string): boolean;
}) {
  for (const [name, each] of Map.groupBy(variables, variable => variable.name)) {
    const schemes = new Set(each.map(variable => variable.scheme));
    const hasDefault = schemes.has(ColorScheme.DEFAULT);
    const hasBothThemes = schemes.has(ColorScheme.LIGHT) && schemes.has(ColorScheme.DARK);
    const isComplete = hasDefault || hasBothThemes;
    const [first] = each;
    const isReportable = !isComplete && first !== undefined && isResource(name);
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

const STYLESHEET_FILE = ".css";
// The custom property a `light-dark()` was given, which its declaration reads
const GENERATED = /^--light-dark-\d+$/u;

const WHOLE_GENERATED = /^var\((?<name>--light-dark-\d+)\)$/u;

// A property that is one `light-dark()` holds the light color in the light
// theme and the dark one in the dark theme itself, whoever reads it.
function withThemedValues(variables: Translator["variables"]) {
  return variables.flatMap(variable => {
    const generated = WHOLE_GENERATED.exec(variable.value)?.groups?.["name"];
    const isThemed = generated !== undefined && variable.scheme === ColorScheme.DEFAULT;
    return isThemed ? variables.filter(({ name }) => name === generated).map(({ value, scheme }) => ({
      ...variable,
      value,
      scheme
    })) : [variable];
  });
}

/**
 * Turns the custom properties of `:root` into resources. One whose value no
 * resource holds (`--ease: ease-out`) is none, which is a problem only where
 * nothing in the sheet reads it: `resolveVariables` writes the others in.
 */
export function buildVariableResources({ translator, referenced }: {
  translator: Translator;
  /** The custom properties the sheet's values read. */
  referenced: ReadonlySet<string>;
}) {
  const { resources } = translator.input;
  // The components that import a stylesheet file may read what it does not
  const isShared = translator.input.file.endsWith(STYLESHEET_FILE);
  const variables = withThemedValues(translator.variables);
  const values = new Map(variables.map(({ name, value }) => [name, value]));
  const entries = variables.flatMap(variable => variableEntries({
    variable,
    catalogue: resources,
    declared: variables,
    reportProblem(message) {
      const isKnown = resources.keyOf(resourceNameOf(variable.name)) !== undefined;
      const isRead = isShared || referenced.has(variable.name) || GENERATED.test(variable.name);
      const isWrittenIn = isRead && !isKnown && !isCircular({
        name: variable.name,
        values
      });
      if (!isWrittenIn) {
        reportDeclarationProblem({
          translator,
          at: variable.at,
          message
        });
      }
    }
  }));
  for (const entry of entries) {
    translator.kinds.set(entry.key, entry.kind);
  }

  const resourceKeys = new Set(entries.map(({ key }) => key));
  reportIncompleteVariables({
    translator,
    variables,
    isResource: name => resourceKeys.has(resources.keyOf(resourceNameOf(name)) ?? resourceNameOf(name))
  });

  const isNone = entries.length === 0;
  return isNone ? null : dictionaryWithAliases({
    entries: entries.map(entryOf),
    catalogue: resources
  });
}
