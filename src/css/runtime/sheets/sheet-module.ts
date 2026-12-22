import type { ResourceCatalogue } from "./resources.ts";
import type { CompileOptions, Warning } from "svelte/compiler";
import { type Diagnostic, type Rule, SEVERITY_WARNING, type StyleSheetData } from "#src/css/translate/types.js";
import { compile } from "svelte/compiler";
import { withInstancesAsElements, withScopedInstances } from "#src/css/relational/selectors/scope.js";
import { resolveRelationalSelectors } from "#src/css/relational/relational.js";
import { markupStyleProperties } from "#src/css/validate/checks/markup-declarations.js";
import { groupRegistration, hotRegistration, registrationCode, SheetError } from "./sheet-registration.ts";
import { sharedStylesheetsOf, withSharedResources } from "./shared-sheets.ts";
import { errorsOf, translateStyleSheet } from "#src/css/translate/translate.js";

export { SheetError } from "./sheet-registration.ts";

/**
 * Neither a query nor `.svelte.` in the name: the Vite plugin compiles
 * `a.svelte?x` as a component and `a.svelte.x` as a rune module.
 */
export const SHEET_SUFFIX = "-winui-css.js";

const UNUSED_SELECTOR = "css_unused_selector";

const PROBE = "<i></i><style>i{color:red}</style>";

/**
 * A `.svelte` file's `<style>` as the JavaScript module that registers its
 * sheet: Svelte compiles the component (scoping the selectors), the
 * translation turns the CSS it emitted into WinUI Style data, and the module
 * hands that data to the runtime. Node only: it runs in the build.
 */
export interface SheetModuleInput {
  /** The component's path as Svelte was given it (the hash is made from it). */
  filename: string;
  source: string;
  /** A short, stable name for the sheet and for diagnostics (the project-relative path). */
  sheetId: string;
  resources: ResourceCatalogue;
  /** The module that exports registerStyleSheet. */
  runtimeModule: string;
  /**
   * The options the component itself is compiled with; the CSS must come out
   * with the same scoping class, so pass the same ones.
   */
  compilerOptions?: CompileOptions | undefined;
  /**
   * Under the dev server, the folder the sheet ids are relative to: the module
   * accepts hot updates, so editing the `<style>` registers it again, and
   * removes the sheets whose files are gone.
   */
  hotRoot?: string | undefined;
}

/** A sheet's registration module, with the sheet data and the diagnostics it produced. */
export interface SheetModule {
  code: string;
  sheet: StyleSheetData;
  diagnostics: Diagnostic[];
}

const probed = new Map<string, string>();

const TRANSLATION_CACHE_SIZE = 64;

interface CachedTranslation {
  resources: ResourceCatalogue;
  compilerOptions: CompileOptions | undefined;
  translation: ReturnType<typeof translateUncached>;
}

const translations = new Map<string, CachedTranslation>();

/**
 * The scoping class Svelte gives the elements of the component at `filename`
 * (`svelte-` and a hash its compiler makes of the path relative to
 * `rootDir`, the working folder by default). It is read out of a compile of a
 * probe component with the same `filename` and `rootDir` and Svelte's own
 * default `cssHash`, so the class on a component instance is the class Svelte
 * puts on the style rule, whatever the working folder.
 */
export function scopeClassOf({ filename, rootDir }: {
  filename: string;
  rootDir?: string | undefined;
}) {
  const key = [process.cwd(), rootDir, filename].join("|");
  const known = probed.get(key);
  const hasKnown = known !== undefined;
  if (hasKnown) {
    return known;
  }

  const { css } = compile(PROBE, {
    filename,
    css: "external",
    ...rootDir !== undefined && {
      rootDir
    }
  });
  const found = /svelte-[a-z0-9]+/u.exec(css?.code ?? "")?.[0] ?? "";
  probed.set(key, found);
  return found;
}

/**
 * The component's source as Svelte compiles it for the window: relational
 * selectors resolved, and the scope class on every component instance, so the
 * sheet's scoped selectors match the elements and instances the markup writes.
 */
export function scopedMarkup({ source, file, filename, rootDir }: {
  source: string;
  file: string;
  filename: string;
  rootDir?: string | undefined;
}) {
  return withScopedInstances({
    source: resolveRelationalSelectors({
      source,
      file
    }).source,
    scopeOf: () => scopeClassOf({
      filename,
      rootDir
    })
  });
}

// The properties a component's markup sets (`style:clip-path={shape}`) as
// rules, so the opt-in groups they need are registered as they are for a
// `<style>`: a window that never reads a clip in a stylesheet still parses
// one a directive gives.
function markupRulesOf(source: string) {
  const properties = markupStyleProperties(source);
  const hasProperties = properties.length > 0;
  if (!hasProperties) {
    return [];
  }

  const rule: Rule = {
    elementType: null,
    classes: [],
    state: null,
    specificity: 0,
    order: 0,
    resourcesXaml: null,
    declarations: properties.map(property => ({
      property,
      value: "",
      isImportant: false,
      at: {
        line: 1,
        column: 1
      }
    }))
  };
  return [rule];
}

// A component with no `<style>` whose markup needs opt-in groups: the module
// registers them and no sheet.
function markupOnlyModule(input: SheetModuleInput) {
  const sheet: StyleSheetData = {
    id: input.sheetId,
    rules: [],
    keyframes: [],
    resourcesXaml: null
  };
  const groups = groupRegistration({
    sheet,
    markupRules: markupRulesOf(input.source),
    runtimeModule: input.runtimeModule
  });
  const hasGroups = groups.length > 0;
  if (!hasGroups) {
    return null;
  }

  return {
    code: `${groups.join("\n")}\n`,
    sheet,
    diagnostics: []
  };
}

// Svelte's own report of a rule that matches no element or component instance.
function unusedSelectors({ warnings, file }: {
  warnings: readonly Warning[];
  file: string;
}) {
  return warnings.map(({ message, start }) => ({
    severity: SEVERITY_WARNING,
    message,
    file,
    at: {
      line: start?.line ?? 1,
      column: (start?.column ?? 0) + 1
    }
  }));
}

/**
 * The messages of Svelte's `css_unused_selector` warnings for a component read
 * with its instances as elements: what remains unused once a rule may match
 * `<TextBlock class="title">`. The plain compiler, which `svelte-check` and the
 * editor run, cannot see those instances and warns for every such rule.
 */
export function unusedSelectorMessages(input: {
  source: string;
  filename: string;
}) {
  return unusedWarnings(input).map(({ message }) => message);
}

// Svelte's verdict on the component as the author wrote it, instances read as elements: the
// selectors are the author's own, never the generated classes the relational pass puts in their place.
function unusedWarnings({ source, filename }: {
  source: string;
  filename: string;
}) {
  return compile(withInstancesAsElements(source), {
    runes: true,
    filename,
    generate: "client",
    css: "external",
    warningFilter: ({ code }) => code === UNUSED_SELECTOR
  }).warnings;
}

/**
 * Translates a component's `<style>` the way the build does (relational
 * selectors resolved, Svelte compiling and scoping the CSS, then the
 * translation); null when the component has none. The one place the
 * validator and the build share, so they cannot disagree. `markup` is the
 * component as the translation read it, relational selectors resolved.
 */
export function translateComponent(input: Omit<SheetModuleInput, "hotRoot" | "runtimeModule">) {
  const shared = sharedStylesheetsOf(input);
  const key = [input.filename, input.sheetId, input.source, ...shared.map(sheet => sheet.css)].join("|");
  const cached = translations.get(key);
  const isCached = cached?.resources === input.resources && cached.compilerOptions === input.compilerOptions;
  if (isCached) {
    return cached.translation;
  }

  const translation = translateUncached({
    ...input,
    resources: withSharedResources({
      resources: input.resources,
      shared
    })
  });
  translations.delete(key);
  translations.set(key, {
    resources: input.resources,
    compilerOptions: input.compilerOptions,
    translation
  });
  const isFull = translations.size > TRANSLATION_CACHE_SIZE;
  if (isFull) {
    translations.delete(translations.keys().next().value ?? key);
  }

  return translation;
}

function translateUncached(input: Omit<SheetModuleInput, "hotRoot" | "runtimeModule">) {
  const relational = resolveRelationalSelectors({
    source: input.source,
    file: input.sheetId
  });
  const hasRelationalErrors = relational.diagnostics.length > 0;
  if (hasRelationalErrors) {
    return {
      sheet: null,
      fontFaces: [],
      markup: input.source,
      diagnostics: relational.diagnostics
    };
  }

  const result = compile(withInstancesAsElements(relational.source), {
    runes: true,
    ...input.compilerOptions,
    filename: input.filename,
    generate: "client",
    css: "external",
    warningFilter: ({ code }) => code === UNUSED_SELECTOR
  });
  const css = result.css;
  const hasStyles = css !== null && css.code.trim() !== "";
  if (!hasStyles) {
    return null;
  }

  const translation = translateStyleSheet({
    file: input.sheetId,
    css: css.code,
    map: css.map,
    resources: input.resources
  });
  return {
    ...translation,
    markup: relational.source,
    diagnostics: [...unusedSelectors({
      warnings: unusedWarnings({
        source: input.source,
        filename: input.filename
      }),
      file: input.sheetId
    }), ...translation.diagnostics]
  };
}

/**
 * Compiles a component's `<style>` into its registration module; null when
 * the component has no `<style>`. Throws SheetError when the CSS has
 * something WinUI cannot say.
 */
export function compileSheetModule(input: SheetModuleInput) {
  const translation = translateComponent(input);
  const isStyleMissing = translation === null;
  if (isStyleMissing) {
    return markupOnlyModule(input);
  }

  const sheet = translation.sheet;
  const isSheetMissing = sheet === null;
  const hasErrors = isSheetMissing || errorsOf(translation).length > 0;
  if (hasErrors) {
    throw new SheetError(translation.diagnostics);
  }

  const hot = input.hotRoot === undefined ? "" : hotRegistration({
    root: input.hotRoot,
    runtimeModule: input.runtimeModule
  });
  return {
    code: `${registrationCode({
      sheet,
      fontFaces: translation.fontFaces,
      markupRules: markupRulesOf(input.source),
      runtimeModule: input.runtimeModule
    })}${hot}\n`,
    sheet,
    diagnostics: translation.diagnostics
  };
}

/**
 * Compiles a plain `.css` file a component imports into its registration
 * module: the file's rules apply to the whole window, and the custom
 * properties it declares are app-wide resources. Throws SheetError when the
 * CSS has something WinUI cannot say.
 */
export function compileCssFileModule({ source, sheetId, resources, runtimeModule, hotRoot }: Omit<SheetModuleInput, "filename" | "compilerOptions">) {
  const { sheet, diagnostics, fontFaces } = translateStyleSheet({
    file: sheetId,
    css: source,
    resources
  });
  const hasErrors = errorsOf({ diagnostics }).length > 0;
  if (hasErrors) {
    throw new SheetError(diagnostics);
  }

  const hot = hotRoot === undefined ? "" : hotRegistration({
    root: hotRoot,
    runtimeModule
  });
  return {
    code: `${registrationCode({
      sheet,
      fontFaces,
      markupRules: [],
      runtimeModule
    })}${hot}
`,
    sheet,
    diagnostics
  };
}
