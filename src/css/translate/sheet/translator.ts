import { type Severity, SEVERITY_ERROR } from "#src/css/translate/types.js";
import { ColorScheme } from "#src/css/translate/types.js";
import type { MediaCondition } from "#src/css/parse/conditions/media.js";
import type { Variable } from "#src/css/translate/engine/variables.js";
import type { Declaration, Diagnostic, FontFaceRule, Keyframes, Rule, SourcePosition } from "#src/css/translate/types.js";
import type { TranslateInput } from "#src/css/translate/translate.js";
import type { PositionMapper } from "#src/css/parse/syntax/source-map.js";
import type { ResourceKind } from "#src/css/runtime/sheets/resources.js";
import type { LayerOrder } from "#src/css/translate/engine/layers.js";
import type { AtRuleBlock } from "#src/css/parse/syntax/parser.js";
import { unsupportedAtRuleReason } from "#src/css/translate/shorthand/unsupported-properties.js";
import { replaceSafeAreaInsets } from "#src/css/parse/conditions/environment-variables.js";
import { replaceLightDark } from "#src/css/parse/color/light-dark.js";
import { resolveModernColors } from "#src/css/parse/color/modern-colors.js";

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
  diagnostics: Diagnostic[];
  variables: LocatedVariable[];
  /** The kinds of the resources custom properties define, anywhere in the sheet. */
  kinds: Map<string, ResourceKind>;
  rules: Rule[];
  keyframes: Keyframes[];
  fontFaces: FontFaceRule[];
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
    file: translator.input.file,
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

/** The color scheme a media query asks for. */
export function schemeOf({ translator, block }: {
  translator: Translator;
  block: AtRuleBlock;
}) {
  const scheme = block.name === "media" ? SCHEME_QUERIES.find(([query]) => query.test(block.prelude))?.[1] : undefined;
  const isSchemeMissing = scheme === undefined;
  if (isSchemeMissing) {
    const what = block.name === "media" ? `@media ${block.prelude}` : `@${block.name}`;
    const reason = unsupportedAtRuleReason(block.name);
    const advice = reason === "" ? "" : `; ${reason}`;
    reportError({
      translator,
      message: `${what} has no WinUI meaning (@media features restyle as the environment changes, and, for custom properties, only (prefers-color-scheme: dark), (prefers-color-scheme: light), (forced-colors: active) and (prefers-contrast: more) do)${advice}`,
      generatedAt: block.at
    });
    return null;
  }

  return scheme;
}

// A light-dark() is a custom property of the sheet that has the light value in
// the light theme and the dark one in the dark theme.
/** The declaration as the author wrote it. */
export function originalDeclaration({ translator, declaration }: {
  translator: Translator;
  declaration: Declaration;
}) {
  const position = translator.mapPosition(declaration.at);
  const withoutInsets = replaceSafeAreaInsets(declaration.value);
  const { value, pairs } = replaceLightDark({
    value: resolveModernColors({ value: withoutInsets }),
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
      file: translator.input.file,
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
    file: translator.input.file,
    at
  });
}
