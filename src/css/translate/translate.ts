import type { SourceMapV3 } from "#src/css/parse/syntax/source-map.js";
import type { ResourceCatalogue } from "#src/css/runtime/sheets/resources.js";
import { provideCalcFolding } from "#src/css/parse/math/values.js";
import { evaluateCalc } from "#src/css/parse/math/calc.js";
import type { Translator } from "#src/css/translate/sheet/translator.js";
import { createPositionMapper } from "#src/css/parse/syntax/source-map.js";
import { createLayerOrder, rankedLayers, splitImportantLayers } from "#src/css/translate/engine/layers.js";
import { addBlocks } from "#src/css/translate/sheet/at-rules.js";
import { CssSyntaxError, parseCss } from "#src/css/parse/syntax/parser.js";
import { ColorScheme, SEVERITY_ERROR } from "./types.ts";
import { reportDeclarationProblem, reportError } from "#src/css/translate/sheet/translator.js";
import { resolveFontFeatures } from "#src/css/translate/text/font-feature-values.js";
import { buildVariableResources } from "#src/css/translate/sheet/sheet-variables.js";
import { validateKeyframes, validateRules } from "#src/css/translate/sheet/sheet-checks.js";
import type { ImportReader } from "#src/css/conditions/imports/inline-imports.js";
import { prepareSheet } from "#src/css/conditions/prepare-sheet.js";
import { collectScope, createSheetScope } from "#src/css/conditions/scope/sheet-scope.js";
import type { SheetScope } from "#src/css/conditions/scope/sheet-scope.js";
import { supportsHolds } from "#src/css/conditions/supports/supports.js";
import { carryCustomProperties } from "#src/css/translate/functions/variables/carried-properties.js";
import { expandFunctions } from "#src/css/translate/functions/calls/expand-blocks.js";
import { prepareText } from "#src/css/translate/text/text-blocks.js";
import { resolveVariables } from "#src/css/translate/functions/variables/resolve-variables.js";
import { declarationsOf, shareDeclarations } from "#src/css/translate/functions/variables/shared-declarations.js";
import { takePositionTries } from "#src/css/translate/anchor/anchored/position-tries.js";
import { resolveCurrentColor } from "#src/css/translate/paint/current-color.js";
import { prepareBackgrounds } from "#src/css/translate/paint/background/background-sheet.js";
import { addDarkRules } from "#src/css/translate/state/dark-rules.js";
import { addReducedMotionRules } from "#src/css/translate/animation/reduced-motion.js";
import type { Diagnostic, SourcePosition, StyleSheetData, Translation } from "./types.ts";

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
  /** Reads the stylesheets its `@import`s name; without it an `@import` is an error. */
  imports?: ImportReader | undefined;
  /** What the stylesheets it is used with declare: the ones its component imports from the script. */
  scopes?: readonly SheetScope[] | undefined;
}

// What the build says of a stylesheet of its own, for the conditions that ask.
function problemsIn({ css, resources }: Pick<TranslateInput, "css" | "resources">) {
  const { diagnostics } = translateStyleSheet({
    file: "@supports",
    css,
    resources
  });
  return errorsOf({ diagnostics }).map(({ message }) => message);
}

/**
 * Translates a component's compiled CSS into its rules, the XAML of its
 * custom properties, and a diagnostic for everything WinUI cannot say.
 */
export function translateStyleSheet(input: TranslateInput) {
  provideCalcFolding(evaluateCalc);
  function problemsOf(css: string) {
    return problemsIn({
      css,
      resources: input.resources
    });
  }
  const prepared = prepareSheet({
    css: input.css,
    reader: input.imports,
    mapPosition: createPositionMapper(input.map),
    problemsOf
  });
  const scope = createSheetScope(input.scopes);
  const translator: Translator = {
    input,
    mapPosition: prepared.mapPosition,
    fileOf: prepared.fileOf,
    imports: prepared.imports,
    scope,
    diagnostics: prepared.problems.map(({ message, at, file = input.file }) => ({
      severity: SEVERITY_ERROR,
      message,
      file,
      at
    })),
    variables: [],
    kinds: new Map(),
    rules: [],
    keyframes: [],
    fontFaces: [],
    positionTries: new Map(),
    nextOrder: 0,
    layers: createLayerOrder(scope.layers),
    isStartingStyle: false,
    ruleLayers: new Map(),
    lightDarkCount: 0
  };
  function reportAt({ message, at }: {
    message: string;
    at: SourcePosition;
  }) {
    reportError({
      translator,
      message,
      generatedAt: at
    });
  }
  let referenced: ReadonlySet<string> = new Set();
  const shared = declarationsOf(input.scopes);
  let { functions } = shared;
  try {
    const expanded = expandFunctions({
      blocks: parseCss(prepared.css),
      css: prepared.css,
      shared: shared.functions,
      supports: condition => supportsHolds({
        condition,
        problemsOf
      }),
      report: reportAt
    });
    functions = expanded.functions;
    const blocks = prepareText(expanded.blocks);
    for (const problem of collectScope({
      scope,
      blocks
    })) {
      reportAt(problem);
    }

    const carried = carryCustomProperties({
      blocks,
      catalogue: input.resources,
      queried: scope.styles.names
    });
    referenced = carried.referenced;
    const placed = takePositionTries(carried.blocks);
    translator.positionTries = placed.tries;
    addBlocks({
      translator,
      blocks: placed.blocks,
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

  resolveFontFeatures({
    rules: translator.rules,
    values: scope.fontFeatures,
    report: problem => reportDeclarationProblem({
      translator,
      ...problem
    })
  });
  const layers = rankedLayers(translator.layers);
  for (const [rule, layer] of translator.ruleLayers) {
    rule.layer = layers.indexOf(layer);
  }

  resolveCurrentColor(translator);
  prepareBackgrounds(translator);
  const resourcesXaml = buildVariableResources({
    translator,
    referenced
  });
  shareDeclarations({
    scope,
    declarations: {
      functions,
      variables: [...shared.variables, ...translator.variables]
    }
  });
  resolveVariables({
    translator,
    shared: shared.variables,
    catalogue: input.resources.extend(translator.kinds)
  });
  scope.layers.splice(0, Infinity, ...translator.layers.names);
  splitImportantLayers({
    rules: translator.rules,
    count: layers.length
  });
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
      resourcesXaml,
      ...layers.length === 0 ? {} : { layers: translator.layers.names }
    } satisfies StyleSheetData,
    diagnostics: translator.diagnostics,
    fontFaces: translator.fontFaces,
    declaredKinds: translator.kinds,
    /** What the sheet declares for the ones used with it. */
    scope,
    /** The stylesheets it imports, the ones they import included. */
    imports: prepared.imports,
    /** The imported stylesheet a position is in; undefined for the sheet's own. */
    fileOf: prepared.fileOf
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
