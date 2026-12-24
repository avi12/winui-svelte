import { type Severity, SEVERITY_ERROR } from "#src/css/translate/types.js";
import { ColorScheme } from "#src/css/translate/types.js";
import type { MediaCondition } from "#src/css/parse/conditions/media.js";
import type { Variable } from "#src/css/translate/engine/variables.js";
import type { Declaration, Diagnostic, FontFaceRule, Keyframes, Rule, SourcePosition } from "#src/css/translate/types.js";
import type { TranslateInput } from "#src/css/translate/translate.js";
import type { PositionMapper } from "#src/css/parse/syntax/source-map.js";
import type { ResourceKind } from "#src/css/runtime/sheets/resources.js";
import type { LayerOrder } from "#src/css/translate/engine/layers.js";
import type { InlinedImport } from "#src/css/conditions/imports/inline-imports.js";
import type { PositionTries } from "#src/css/translate/anchor/anchored/anchored-longhands.js";
import type { SheetScope } from "#src/css/conditions/scope/sheet-scope.js";
import { replaceEnvironmentVariables } from "#src/css/parse/conditions/environment-variables.js";
import { foldMath } from "#src/css/parse/math/expression/fold.js";
import { replaceLightDark } from "#src/css/parse/color/light-dark.js";
import { resolveModernColors } from "#src/css/parse/color/modern-colors.js";
import { replaceSystemColors } from "#src/css/parse/color/system-colors.js";

// The @media queries that name a scheme: WinUI's theme dictionaries, and the
// high contrast one (forced colors, in CSS's words).
export const SCHEME_QUERIES: readonly [RegExp, ColorScheme][] = [
  [/^\(\s*prefers-color-scheme\s*:\s*dark\s*\)$/iu, ColorScheme.DARK],
  [/^\(\s*prefers-color-scheme\s*:\s*light\s*\)$/iu, ColorScheme.LIGHT],
  [/^\(\s*forced-colors\s*:\s*active\s*\)$/iu, ColorScheme.HIGH_CONTRAST],
  [/^\(\s*prefers-contrast\s*:\s*more\s*\)$/iu, ColorScheme.HIGH_CONTRAST]
];

// A query of the environment (preferences, display, input): the one evaluator reads it at run time.
const NO_BOUNDS = {
  minWidth: null,
  maxWidth: null,
  minHeight: null,
  maxHeight: null
} as const;

/** The media query that stands for an environment. */
export function environmentQuery(prelude: string) {
  return {
    ...NO_BOUNDS,
    query: prelude.trim()
  } satisfies MediaCondition;
}

interface LocatedVariable extends Variable {
  at: SourcePosition;
}

/** The state of translating one style sheet. */
export interface Translator {
  input: TranslateInput;
  mapPosition: PositionMapper;
  /** The imported stylesheet a mapped position is in; undefined for the sheet's own. */
  fileOf(position: SourcePosition): string | undefined;
  /** The stylesheets that stand in place of the `@import`s, by the number written there. */
  imports: readonly InlinedImport[];
  /** The names the sheet and the ones it imports declare for all of their rules. */
  scope: SheetScope;
  diagnostics: Diagnostic[];
  variables: LocatedVariable[];
  /** The kinds of the resources custom properties define, anywhere in the sheet. */
  kinds: Map<string, ResourceKind>;
  rules: Rule[];
  keyframes: Keyframes[];
  fontFaces: FontFaceRule[];
  /** The sheet's `@position-try` rules, which a `position-try-fallbacks` names. */
  positionTries: PositionTries;
  nextOrder: number;
  layers: LayerOrder;
  /** Whether the rules being read are inside `@starting-style`. */
  isStartingStyle: boolean;
  /** The layer each rule was written in, turned into its place once the sheet is read. */
  ruleLayers: Map<Rule, string>;
  /** How many `light-dark()` calls were given a custom property of their own. */
  lightDarkCount: number;
}

/** Records a warning. */
export function report({ translator, severity, message, position }: {
  translator: Translator;
  severity: Severity;
  message: string;
  position: SourcePosition;
}) {
  translator.diagnostics.push({
    severity,
    message,
    file: translator.fileOf(position) ?? translator.input.file,
    at: position
  });
}

/** Records an error. */
export function reportError({ translator, message, generatedAt }: {
  translator: Translator;
  message: string;
  generatedAt: SourcePosition;
}) {
  report({
    translator,
    severity: SEVERITY_ERROR,
    message,
    position: translator.mapPosition(generatedAt)
  });
}

// A light-dark() is a custom property of the sheet that has the light value in
// the light theme and the dark one in the dark theme.
/** The declaration as the author wrote it. */
export function originalDeclaration({ translator, declaration }: {
  translator: Translator;
  declaration: Declaration;
}) {
  const position = translator.mapPosition(declaration.at);
  const folded = foldMath(replaceEnvironmentVariables(declaration.value));
  const { value, pairs } = replaceLightDark({
    value: resolveModernColors({
      value: replaceSystemColors({
        property: declaration.property,
        value: folded
      })
    }),
    nameFor: () => `--light-dark-${translator.lightDarkCount++}`
  });
  for (const { name, light, dark } of pairs) {
    translator.variables.push(
      {
        name,
        value: resolveModernColors({ value: light }),
        scheme: ColorScheme.LIGHT,
        at: position
      },
      {
        name,
        value: resolveModernColors({ value: dark }),
        scheme: ColorScheme.DARK,
        at: position
      }
    );
  }

  return {
    ...declaration,
    property: declaration.property,
    value,
    at: position
  };
}

/** Reports what lowering the declarations found. */
export function reportDeclarations({ translator, declarations, message }: {
  translator: Translator;
  declarations: Declaration[];
  message: string;
}) {
  for (const declaration of declarations) {
    translator.diagnostics.push({
      severity: SEVERITY_ERROR,
      message: `${declaration.property} ${message}`,
      file: translator.fileOf(declaration.at) ?? translator.input.file,
      at: declaration.at
    });
  }
}

/** Reports a problem of one declaration. */
export function reportDeclarationProblem({ translator, at, message }: {
  translator: Translator;
  at: SourcePosition;
  message: string;
}) {
  translator.diagnostics.push({
    severity: SEVERITY_ERROR,
    message,
    file: translator.fileOf(at) ?? translator.input.file,
    at
  });
}
