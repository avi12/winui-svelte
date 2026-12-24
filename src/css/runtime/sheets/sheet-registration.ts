import { type Diagnostic, type FontFaceRule, type Rule, SEVERITY_ERROR, type StyleSheetData } from "#src/css/translate/types.js";
import { formatDiagnostic } from "#src/css/translate/translate.js";
import { LAZY_GROUPS } from "#src/css/translate/engine/lazy-groups.js";

const UNREGISTER_ALIAS = "unregisterWinuiSheet";

const IDS_ALIAS = "winuiSheetIds";

const EXISTS_ALIAS = "winuiFileExists";

const JOIN_ALIAS = "winuiJoin";

/**
 * The code that keeps a sheet's module live under the dev server: an edit
 * registers the sheet again (`accept`), and each evaluation removes the
 * sheets of the components and `.css` files that no longer exist under `root`
 * (moved, renamed or deleted): their rules would otherwise go on styling the
 * controls that come after, remounts included. An installed package's stay: a
 * reinstall moves its files, and the window goes on showing its components.
 */
export function hotRegistration({ root, runtimeModule }: {
  root: string;
  runtimeModule: string;
}) {
  return [
    "",
    `import { styleSheetIds as ${IDS_ALIAS}, unregisterStyleSheet as ${UNREGISTER_ALIAS} } from ${JSON.stringify(runtimeModule)};`,
    `import { existsSync as ${EXISTS_ALIAS} } from "node:fs";`,
    `import { join as ${JOIN_ALIAS} } from "node:path";`,
    "if (import.meta.hot) {",
    "  import.meta.hot.accept();",
    `  for (const id of ${IDS_ALIAS}()) {`,
    `    const isGone = /\\.(?:svelte|css)$/u.test(id) && !id.includes("node_modules/") && !${EXISTS_ALIAS}(${JOIN_ALIAS}(${JSON.stringify(root)}, id));`,
    "    if (isGone) {",
    `      ${UNREGISTER_ALIAS}(id);`,
    "    }",
    "  }",
    "}"
  ].join("\n");
}

/**
 * The code a component's module carries under the dev server: once no module
 * imports the component (it moved, was renamed or deleted), its sheet leaves
 * the window. Vite prunes only the module its importer dropped, never the
 * sheet module the component imports.
 */
export function componentPrune({ sheetId, runtimeModule }: {
  sheetId: string;
  runtimeModule: string;
}) {
  return [
    `import { unregisterStyleSheet as ${UNREGISTER_ALIAS} } from ${JSON.stringify(runtimeModule)};`,
    "if (import.meta.hot) {",
    `  import.meta.hot.prune(() => ${UNREGISTER_ALIAS}(${JSON.stringify(sheetId)}));`,
    "}"
  ].join("\n");
}

const REGISTER_ALIAS = "registerWinuiSheet";

const GROUPS_ALIAS = "registerWinuiGroups";

const LAZY_ALIAS = "winuiLazyGroups";

const FONT_ALIAS = "registerWinuiFont";

const WEB_FONT_ALIAS = "registerWinuiWebFont";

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
  const used = LAZY_GROUPS.filter(lazy => [sheet.rules, markupRules].some(rules => rules.some(rule => lazy.isNeededBy(rule, rules))));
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
    ...used.map(({ namesFiles }, index) => {
      // Where the sheet is, for the files its rules name
      const place = namesFiles === true ? `{ base: import.meta.url, sheet: ${JSON.stringify(sheet.id)} }` : "";
      return `${GROUPS_ALIAS}(${LAZY_ALIAS}${index}(${place}));`;
    })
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

  const hasPacked = fontFaces.some(({ isPacked }) => isPacked);
  const hasPlain = fontFaces.some(({ isPacked }) => !isPacked);
  return [
    ...hasPlain ? [`import { registerFont as ${FONT_ALIAS} } from ${JSON.stringify(runtimeModule)};`] : [],
    ...hasPacked ? [`import { registerWebFont as ${WEB_FONT_ALIAS} } from ${JSON.stringify(`${runtimeModule}/web-fonts`)};`] : [],
    ...fontFaces.map(({ family, source, isPacked }) => `${isPacked ? WEB_FONT_ALIAS : FONT_ALIAS}({ family: ${JSON.stringify(family)}, source: ${JSON.stringify(source)}, base: import.meta.url });`)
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
