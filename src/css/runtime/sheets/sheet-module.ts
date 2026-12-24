import { DerivedMap } from "#src/runtime/derived-map.js";
import type { ResourceCatalogue } from "./resources.ts";
import type { CompileOptions } from "svelte/compiler";
import { type Diagnostic, type Rule, type StyleSheetData } from "#src/css/translate/types.js";
import { compile } from "svelte/compiler";
import { withScopedInstances } from "#src/css/relational/selectors/scope.js";
import { resolveRelationalSelectors } from "#src/css/relational/relational.js";
import { markupStyleProperties } from "#src/css/validate/checks/markup-declarations.js";
import { groupRegistration, hotRegistration, registrationCode, SheetError } from "./sheet-registration.ts";
import { answeredComponent, translateComponent } from "./component-translation.ts";
import { createImportReader } from "./import-reader.ts";
import { errorsOf, translateStyleSheet } from "#src/css/translate/translate.js";
import { loadWinuiCatalogue } from "#src/css/translate/engine/catalogue.js";

export { translateComponent, unusedSelectorMessages } from "./component-translation.ts";
export { SheetError } from "./sheet-registration.ts";

/**
 * Neither a query nor `.svelte.` in the name: the Vite plugin compiles
 * `a.svelte?x` as a component and `a.svelte.x` as a rune module.
 */
export const SHEET_SUFFIX = "-winui-css.js";

const AT_SUPPORTS = /@supports/iu;

const SCOPE_PROBE = "<i></i><style>i{color:red}</style>";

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

const probed = new DerivedMap<string, string>();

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

  const { css } = compile(SCOPE_PROBE, {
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
      source: AT_SUPPORTS.test(source) ? answeredComponent({
        source,
        file,
        resources: loadWinuiCatalogue()
      }).source : source,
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
export function compileCssFileModule({ filename = "", source, sheetId, resources, runtimeModule, hotRoot }: Omit<SheetModuleInput, "filename" | "compilerOptions"> & {
  /** The file's own path, which its `@import`s are relative to. */
  filename?: string;
}) {
  const imports = createImportReader({
    filename,
    sheetId
  });
  const { sheet, diagnostics, fontFaces } = translateStyleSheet({
    file: sheetId,
    css: source,
    resources,
    imports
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
    diagnostics,
    /** The stylesheets it imports, with their text. */
    reads: imports.reads
  };
}
