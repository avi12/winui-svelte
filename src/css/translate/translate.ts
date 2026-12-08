import type { SourceMapV3 } from "#src/css/parse/syntax/source-map.js";
import type { ResourceCatalogue } from "#src/css/runtime/sheets/resources.js";
import { provideCalcFolding } from "#src/css/parse/math/values.js";
import { evaluateCalc } from "#src/css/parse/math/calc.js";
import type { Translator } from "#src/css/translate/sheet/translator.js";
import { createPositionMapper } from "#src/css/parse/syntax/source-map.js";
import { createLayerOrder, layerRank } from "#src/css/translate/engine/layers.js";
import { addBlocks } from "#src/css/translate/sheet/at-rules.js";
import { CssSyntaxError, parseCss } from "#src/css/parse/syntax/parser.js";
import { ColorScheme, SEVERITY_ERROR } from "./types.ts";
import { reportError } from "#src/css/translate/sheet/translator.js";
import { buildVariableResources, foldStaticCalc, resolveRelativeColors } from "#src/css/translate/sheet/sheet-variables.js";
import { validateKeyframes, validateRules } from "#src/css/translate/sheet/sheet-checks.js";
import { addDarkRules } from "#src/css/translate/state/dark-rules.js";
import { addReducedMotionRules } from "#src/css/translate/animation/reduced-motion.js";
import type { Diagnostic, StyleSheetData, Translation } from "./types.ts";

/**
 * What to translate: Svelte's compiled CSS for one component. Its rules
 * become data the runtime matches against elements, its custom properties
 * (`--accent`) become a XAML ResourceDictionary, and everything WinUI cannot
 * say is a diagnostic with the line the author wrote.
 */
export interface TranslateInput {
  /** Names the sheet and prefixes its diagnostics. */
  file: string;
  /** `css.code` of Svelte's compile result (css: "external"). */
  css: string;
  map?: SourceMapV3 | undefined;
  resources: ResourceCatalogue;
}

/**
 * Translates a component's compiled CSS into its rules, the XAML of its
 * custom properties, and a diagnostic for everything WinUI cannot say.
 */
export function translateStyleSheet(input: TranslateInput) {
  provideCalcFolding(evaluateCalc);
  const translator: Translator = {
    input,
    mapPosition: createPositionMapper(input.map),
    diagnostics: [],
    variables: [],
    kinds: new Map(),
    rules: [],
    keyframes: [],
    fontFaces: [],
    nextOrder: 0,
    layers: createLayerOrder(),
    isStartingStyle: false,
    ruleLayers: new Map(),
    lightDarkCount: 0
  };
  try {
    addBlocks({
      translator,
      blocks: parseCss(input.css),
      scheme: ColorScheme.DEFAULT,
      media: null
    });
  } catch (error) {
    if (!(error instanceof CssSyntaxError)) {
      throw error;
    }

    reportError({
      translator,
      message: error.message,
      generatedAt: error.position
    });
  }

  for (const [rule, layer] of translator.ruleLayers) {
    rule.layer = layerRank({
      order: translator.layers,
      name: layer
    });
  }

  resolveRelativeColors(translator);
  foldStaticCalc(translator);
  const resourcesXaml = buildVariableResources(translator);
  validateKeyframes(translator);
  validateRules({
    translator,
    catalogue: input.resources.extend(translator.kinds)
  });
  addDarkRules({
    rules: translator.rules,
    variables: translator.variables
  });
  addReducedMotionRules(translator.rules);
  return {
    sheet: {
      id: input.file,
      rules: translator.rules,
      keyframes: translator.keyframes,
      resourcesXaml
    } satisfies StyleSheetData,
    diagnostics: translator.diagnostics,
    fontFaces: translator.fontFaces,
    declaredKinds: translator.kinds
  };
}

/** One diagnostic as a line of build output: `file:line:column: message`. */
export function formatDiagnostic(diagnostic: Diagnostic) {
  const prefix = `${diagnostic.file}:${diagnostic.at.line}:${diagnostic.at.column}:`;
  return diagnostic.severity === SEVERITY_ERROR ? `${prefix} ${diagnostic.message}` : `${prefix} warning: ${diagnostic.message}`;
}

/** The error diagnostics of a translation. */
export function errorsOf(translation: Pick<Translation, "diagnostics">) {
  return translation.diagnostics.filter(diagnostic => diagnostic.severity === SEVERITY_ERROR);
}
