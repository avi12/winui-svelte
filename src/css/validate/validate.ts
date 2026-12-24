import { type Severity, SEVERITY_ERROR, SEVERITY_WARNING } from "#src/css/translate/types.js";
import type { ResourceCatalogue } from "#src/css/runtime/sheets/resources.js";
import type { CompileOptions } from "svelte/compiler";
import { frameOf, positionAt, ValidationCode } from "./diagnostic.ts";
import type { ValidationDiagnostic } from "./diagnostic.ts";
import { replaceCalls } from "#src/css/parse/syntax/calls.js";
import { foldMath, MATH_CALL } from "#src/css/parse/math/expression/fold.js";
import { LENGTH_UNITS, LengthUnitKind } from "#src/css/parse/math/units.js";
import type { Located } from "#src/css/validate/checks/markup-declarations.js";
import { RESOLUTION_UNITS } from "#src/css/media/query.js";
import { answeredComponent } from "#src/css/runtime/sheets/component-translation.js";
import { GRID_TRACK_PROPERTIES, GRID_TRACK_VERDICTS } from "#src/css/translate/layout/grid-track-verdicts.js";
import type { Diagnostic } from "#src/css/translate/types.js";
import { DECLARATION_START, declarationEnd, declarationsOf, NOT_NEWLINE, offsetOf, styleRange } from "#src/css/validate/checks/source-ranges.js";
import { translateComponent } from "#src/css/runtime/sheets/sheet-module.js";
import { elementPropertyDiagnostics } from "#src/css/validate/checks/element-properties.js";
import { parseCss } from "#src/css/parse/syntax/parser.js";
import { MEASURED_IN_BOX } from "#src/css/parse/paint/clip/clip-length.js";
import { markupDeclarations } from "#src/css/validate/checks/markup-declarations.js";
import { withoutRollbacks } from "#src/css/translate/functions/keywords/wide-keywords.js";
import { unsupportedValueReason } from "#src/css/translate/unsupported/reasons.js";

/** What to validate: a `.svelte` file's source. */
export interface ValidateInput {
  source: string;
  /** The component's path, as Svelte is given it. */
  filename: string;
  resources: ResourceCatalogue;
  /** The name the translation gives the sheet; default `filename`. */
  sheetId?: string;
  compilerOptions?: CompileOptions | undefined;
}

interface Finding {
  code: ValidationCode;
  severity: Severity;
  message: string;
  suggestion: string;
  /** Offsets of the exact text at fault. */
  start: number;
  end: number;
  /** Where the declaration starts, or -1 when the finding is not on one. */
  declarationStart: number;
  /** Kept only when the translation also errored on the declaration: it explains that error. */
  isAdvice?: boolean;
}

const NUMBER_WITH_UNIT = /(?<![\w#.-])(-?\d*\.?\d+)([a-z]+|%)(?![\w%-])/giu;

const QUOTED = /"[^"]*"|'[^']*'|url\([^"')]*\)/giu;

const NO_MEANING = /has no WinUI meaning/u;

const AT_RULE_MESSAGE = /^@/u;
const SELECTOR_MESSAGE = /^selector "(?!.*cannot be read as a selector$)/su;

function finding(input: Finding) {
  return input;
}

function diagnosticOf(input: ValidationDiagnostic) {
  return input;
}

// A value with the math functions blanked that the build cannot work out: a
// unit that only the layout knows is reported apart there.
function withoutDynamicFunctions(value: string) {
  return replaceCalls({
    value,
    pattern: MATH_CALL,
    replace: call => foldMath(call) === call ? " ".repeat(call.length) : null
  });
}

const PERCENT = "%";
const MEDIA_RULE = "@media";
const IMAGE_SET_CALL = /(?<![\w-])(?:-webkit-)?image-set\(/giu;
const RESOLUTION_FEATURE = /(?<![\w-])(?:(?:min|max)-)?resolution(?![\w-])/iu;

// What to say about one number with a unit, or null when WinUI reads it as it is written.
function verdictOf({ unit, isInsideMath }: {
  unit: string;
  isInsideMath: boolean;
}) {
  const verdict = LENGTH_UNITS.get(unit);
  const isUnknown = verdict === undefined;
  if (isUnknown) {
    return {
      message: `the unit ${unit} is not a CSS unit WinUI knows`,
      suggestion: "write px, deg, s, ms or fr"
    };
  }

  const isNative = verdict.kind === LengthUnitKind.NATIVE;
  const isPlainPercent = unit === PERCENT && !isInsideMath;
  const isAccepted = isNative || isPlainPercent;
  if (isAccepted) {
    return null;
  }

  return {
    message: `the unit ${unit} has no WinUI equivalent (${verdict.reason ?? ""}): ${verdict.advice ?? ""}`,
    suggestion: verdict.advice ?? ""
  };
}

// Whether a place in a value is inside an `image-set()`, whose files are told apart by their resolution.
function isInImageSet({ value, index }: {
  value: string;
  index: number;
}) {
  const without = replaceCalls({
    value,
    pattern: IMAGE_SET_CALL,
    replace: call => " ".repeat(call.length)
  });
  return without[index] !== value[index];
}

// Whether a number stands in `(resolution >= 2dppx)` or in an `image-set()`: the places a resolution is asked for.
function isResolution({ located, unit, index }: {
  located: Located;
  unit: string;
  index: number;
}) {
  const { property, value } = located;
  const feature = value.slice(value.lastIndexOf("(", index), value.indexOf(")", index));
  const isAskedFor = property === MEDIA_RULE ? RESOLUTION_FEATURE.test(feature) : isInImageSet({
    value,
    index
  });
  return RESOLUTION_UNITS.has(unit) && isAskedFor;
}

function unitFindings(located: Located) {
  const findings: Finding[] = [];
  const masked = withoutDynamicFunctions(located.value);
  // Path data and file names are text: the 60Z of path("L0 60Z") has no unit
  const written = located.value.replaceAll(QUOTED, text => " ".repeat(text.length));
  for (const match of written.matchAll(NUMBER_WITH_UNIT)) {
    const unit = (match[2] ?? "").toLowerCase();
    const isInsideMath = !MEASURED_IN_BOX.has(located.property) && masked.slice(match.index, match.index + match[0].length).trim() === "";
    const verdict = verdictOf({
      unit,
      isInsideMath
    });
    const isAccepted = verdict === null || isResolution({
      located,
      unit,
      index: match.index
    });
    if (isAccepted) {
      continue;
    }

    findings.push(
      finding({
        ...verdict,
        start: located.valueStart + match.index,
        end: located.valueStart + match.index + match[0].length,
        declarationStart: located.start,
        code: ValidationCode.UNSUPPORTED_UNIT,
        severity: SEVERITY_ERROR
      })
    );
  }

  return findings;
}

function gridFindings(located: Located) {
  const isTracks = GRID_TRACK_PROPERTIES.has(located.property);
  if (!isTracks) {
    return [];
  }

  const masked = withoutDynamicFunctions(located.value);
  return GRID_TRACK_VERDICTS.flatMap(verdict => [...masked.matchAll(verdict.pattern)].map(match => finding({
    code: verdict.severity === SEVERITY_WARNING ? ValidationCode.PARTIAL_SUPPORT : ValidationCode.UNSUPPORTED_GRID_TRACK,
    severity: verdict.severity,
    message: `${verdict.what(match)} ${verdict.reason}: ${verdict.advice}`,
    suggestion: verdict.advice,
    start: located.valueStart + match.index,
    end: located.valueStart + match.index + match[0].length,
    declarationStart: located.start,
    isAdvice: verdict.isResolvable === true
  })));
}

// Why a value the translation refused has no WinUI meaning, where the tables say.
function valueFindings(located: Located) {
  const refusal = unsupportedValueReason(located);
  const isUnexplained = refusal === null;
  return isUnexplained ? [] : [finding({
    code: ValidationCode.UNSUPPORTED_PROPERTY,
    severity: SEVERITY_ERROR,
    message: `${located.property}: ${refusal.part} has no WinUI meaning (${refusal.reason})`,
    suggestion: "",
    start: located.valueStart + refusal.start,
    end: located.valueStart + refusal.end,
    declarationStart: located.start,
    isAdvice: true
  })];
}

function codeOf(message: string) {
  const isAtRule = AT_RULE_MESSAGE.test(message);
  if (isAtRule) {
    return ValidationCode.UNSUPPORTED_AT_RULE;
  }

  if (SELECTOR_MESSAGE.test(message)) {
    return ValidationCode.UNSUPPORTED_SELECTOR;
  }

  return NO_MEANING.test(message) ? ValidationCode.UNSUPPORTED_PROPERTY : ValidationCode.INVALID_CSS;
}

function translated({ diagnostic, source, code = codeOf(diagnostic.message) }: {
  diagnostic: Diagnostic;
  source: string;
  code?: ValidationCode;
}) {
  const start = offsetOf({
    source,
    line: diagnostic.at.line,
    column: diagnostic.at.column
  });
  const isDeclaration = DECLARATION_START.test(source.slice(start));
  const end = declarationEnd({
    source,
    start
  });
  return finding({
    code,
    severity: diagnostic.severity,
    message: diagnostic.message,
    suggestion: "",
    start,
    end: start + source.slice(start, end).trimEnd().length,
    declarationStart: isDeclaration ? start : -1
  });
}

// A component that does not compile is Svelte's to report, with its own error.
function translationOf(input: ValidateInput) {
  try {
    return translateComponent({
      filename: input.filename,
      source: input.source,
      sheetId: input.sheetId ?? input.filename,
      resources: input.resources,
      compilerOptions: input.compilerOptions
    });
  } catch {
    return null;
  }
}

// What the rules set that the element types they style cannot take: the errors WinUI would raise as the window opens.
function onElements({ translation, source, filename }: {
  translation: ReturnType<typeof translationOf>;
  source: string;
  filename: string;
}) {
  const sheet = translation?.sheet ?? null;
  const isMarkup = sheet !== null && translation !== null && !filename.endsWith(".css");
  if (!isMarkup) {
    return [];
  }

  return elementPropertyDiagnostics({
    markup: translation.markup,
    source,
    filename,
    rules: withoutRollbacks(sheet.rules).filter(({ declarations }) => declarations.every(({ at }) => translation.fileOf(at) === undefined)),
    keyframes: sheet.keyframes
  }).map(diagnostic => translated({
    diagnostic,
    source,
    code: ValidationCode.UNSUPPORTED_ON_ELEMENT
  }));
}

// What is wrong in the stylesheets it imports, each in the file and at the place that says it.
function inImports({ translation, sheetId }: {
  translation: ReturnType<typeof translationOf>;
  sheetId: string;
}) {
  const sources = new Map((translation?.imports ?? []).map(({ id, css }) => [id, css]));
  return (translation?.diagnostics ?? []).filter(({ file }) => file !== sheetId).map(diagnostic => {
    const source = sources.get(diagnostic.file) ?? "";
    return toDiagnostic({
      source,
      filename: diagnostic.file,
      found: translated({
        diagnostic,
        source
      })
    });
  });
}

function toDiagnostic({ found, source, filename }: {
  found: Finding;
  source: string;
  filename: string;
}) {
  const start = positionAt({
    source,
    character: found.start
  });
  const end = positionAt({
    source,
    character: found.end
  });
  return diagnosticOf({
    code: found.code,
    severity: found.severity,
    message: found.message,
    filename,
    start,
    end,
    frame: frameOf({
      source,
      start,
      end
    }),
    suggestion: found.suggestion
  });
}

/**
 * Checks a component's `<style>` for everything WinUI cannot say, and says
 * where and what to write instead. This is the one validator: the Svelte
 * preprocessor, the Vite plugin and the stylelint rules all call it, so a
 * hand-coder and an agent get the same message and position through every
 * channel. It runs the build's own translation (so the tables are the same)
 * and adds the explanations the tables hold: unit verdicts and grid tracks.
 */
export function validateComponent(input: ValidateInput) {
  const { source, filename } = input;
  const range = styleRange({
    source,
    filename
  });
  const isStylesheet = filename.endsWith(".css");
  const answered = isStylesheet ? source : answeredComponent({
    source,
    file: filename,
    resources: input.resources
  }).source;
  const padded = range === null ? "" : source.slice(0, range.start).replaceAll(NOT_NEWLINE, " ") + answered.slice(range.start, range.end);
  const located = [
    ...declarationsOf({
      blocks: range === null ? [] : parseCss(padded),
      source: padded
    }),
    ...isStylesheet ? [] : markupDeclarations(source)
  ];
  const translation = translationOf(input);
  const sheetId = input.sheetId ?? filename;
  const fromTranslation = (translation?.diagnostics ?? []).filter(({ file }) => file === sheetId).map(diagnostic => translated({
    diagnostic,
    source
  }));
  const failedAt = new Set(fromTranslation.filter(item => item.severity === SEVERITY_ERROR).map(item => item.declarationStart));
  const all = located.flatMap(item => [...unitFindings(item), ...gridFindings(item), ...valueFindings(item)]);
  const own = all.filter(item => {
    const isExplaining = item.isAdvice === true;
    const isOverlapped = all.some(other => other.isAdvice !== true && other.start < item.end && item.start < other.end);
    const isNeeded = failedAt.has(item.declarationStart) && !isOverlapped;
    return isExplaining ? isNeeded : true;
  });
  const explainedAt = new Set(own.map(item => item.declarationStart));
  const remaining = fromTranslation.filter(item => {
    const isDeclarationExplained = explainedAt.has(item.declarationStart);
    const isRangeExplained = own.some(found => item.start <= found.start && found.end <= item.end);
    return !isDeclarationExplained && !isRangeExplained;
  });
  const unsupportedOnElements = onElements({
    translation,
    source,
    filename
  });
  return [...inImports({
    translation,
    sheetId
  }), ...[...own, ...remaining, ...unsupportedOnElements]
    .sort((first, second) => first.start - second.start)
    .map(found => toDiagnostic({
      found,
      source,
      filename
    }))];
}
