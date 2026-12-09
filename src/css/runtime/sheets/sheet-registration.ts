import { type Diagnostic, type FontFaceRule, type Rule, SEVERITY_ERROR, type StyleSheetData } from "#src/css/translate/types.js";
import { formatDiagnostic } from "#src/css/translate/translate.js";
import { LAZY_GROUPS } from "#src/css/translate/engine/lazy-groups.js";

export const HOT_ACCEPT = "\nif (import.meta.hot) {\n  import.meta.hot.accept();\n}";

const REGISTER_ALIAS = "registerWinuiSheet";

const GROUPS_ALIAS = "registerWinuiGroups";

const LAZY_ALIAS = "winuiLazyGroups";

const FONT_ALIAS = "registerWinuiFont";

/** A stylesheet with something WinUI cannot say; the message lists every error, one per line. */
export class SheetError extends Error {
  readonly diagnostics: Diagnostic[];

  constructor(diagnostics: Diagnostic[]) {
    super(diagnostics.filter(diagnostic => diagnostic.severity === SEVERITY_ERROR).map(formatDiagnostic).join("\n"));
    this.diagnostics = diagnostics;
  }
}

// The imports and calls that register the opt-in groups the sheet's properties need.
/** The code that registers the property groups a sheet needs. */
export function groupRegistration({ sheet, markupRules, runtimeModule }: {
  sheet: StyleSheetData;
  markupRules: readonly Rule[];
  runtimeModule: string;
}) {
  const used = LAZY_GROUPS.filter(lazy => sheet.rules.some(lazy.isNeededBy) || markupRules.some(lazy.isNeededBy));
  const hasUsed = used.length > 0;
  if (!hasUsed) {
    return [];
  }

  const imports = used.map((lazy, index) => {
    const from = JSON.stringify(runtimeModule + lazy.subpath);
    return `import { ${lazy.exportName} as ${LAZY_ALIAS}${index} } from ${from};`;
  });
  return [
    `import { registerPropertyGroups as ${GROUPS_ALIAS} } from ${JSON.stringify(runtimeModule)};`,
    ...imports,
    ...used.map((_, index) => `${GROUPS_ALIAS}(${LAZY_ALIAS}${index}());`)
  ];
}

// The calls that register the font files a sheet's `@font-face` rules name,
// each relative to this module (the sheet's own folder).
function fontRegistration({ fontFaces, runtimeModule }: {
  fontFaces: readonly FontFaceRule[];
  runtimeModule: string;
}) {
  const hasFonts = fontFaces.length > 0;
  if (!hasFonts) {
    return [];
  }

  return [
    `import { registerFont as ${FONT_ALIAS} } from ${JSON.stringify(runtimeModule)};`,
    ...fontFaces.map(({ family, source }) => `${FONT_ALIAS}({ family: ${JSON.stringify(family)}, source: ${JSON.stringify(source)}, base: import.meta.url });`)
  ];
}

// The statements that register a sheet. They name nothing a component might
// (the import is aliased), so they can be appended to a compiled component.
/** The code that registers a sheet at run time. */
export function registrationCode({ sheet, fontFaces, markupRules, runtimeModule }: {
  sheet: StyleSheetData;
  fontFaces: readonly FontFaceRule[];
  markupRules: readonly Rule[];
  runtimeModule: string;
}) {
  return [
    ...fontRegistration({
      fontFaces,
      runtimeModule
    }),
    `import { registerStyleSheet as ${REGISTER_ALIAS} } from ${JSON.stringify(runtimeModule)};`,
    ...groupRegistration({
      sheet,
      markupRules,
      runtimeModule
    }),
    `${REGISTER_ALIAS}(${JSON.stringify(sheet)});`
  ].join("\n");
}
