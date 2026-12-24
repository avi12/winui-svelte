import { SEVERITY_ERROR, SEVERITY_WARNING } from "#src/css/translate/types.js";
import { compileCssFileModule, compileSheetModule, SHEET_SUFFIX, SheetError, translateComponent } from "./runtime/sheets/sheet-module.ts";
import { componentPrune } from "./runtime/sheets/sheet-registration.ts";
import { loadWinuiCatalogue } from "./translate/engine/catalogue.ts";
import { formatDiagnostic } from "./translate/translate.ts";
import { formatValidation } from "./validate/diagnostic.ts";
import { markupStyleProperties } from "./validate/checks/markup-declarations.ts";
import { validateComponent } from "./validate/validate.ts";
import { imagesOfSheet } from "#src/css/paint/built-images.js";
import { fileNow } from "#src/vite/dev/live/moved-dependencies.js";
import { readFileSync } from "node:fs";
import path from "node:path";
import type { CompileOptions } from "svelte/compiler";
import type { Plugin } from "vite";

/** Options of the `winuiCss` Vite plugin. */
export interface WinuiCssOptions {
  /** Sheet ids and diagnostics are paths relative to this; default Vite's root. */
  root?: string;
  compilerOptions?: CompileOptions;
  /** The module that exports registerStyleSheet, as the window imports it. */
  runtimeModule?: string;
  /**
   * What a `<style>` WinUI cannot say does: "fail" the load; "report" the
   * line on stderr and register nothing, so an open window stays up (dev); or
   * "report-when-serving", which reports under the dev server and fails a
   * build, so a shipped window never lacks its styles.
   */
  onError?: "fail" | "report" | "report-when-serving";
}

const PLUGIN_NAME = "winui-svelte:css";
const DEFAULT_RUNTIME_MODULE = "winui-svelte/css";
const QUERY_START = "?";
const SVELTE_EXTENSION = ".svelte";
const CSS_EXTENSION = ".css";
const sharedImport = /(import\s+)(["'])(\.{1,2}\/[^"'\n]+\.css)\2/gu;
const STYLE_OPENING = "<style";
const styleBlocks = /<style[\s\S]*?<\/style>/gu;
const SHARED_SHEET_ENDING = `${CSS_EXTENSION}${SHEET_SUFFIX}`;
const EMPTY_SHEET = "export default null;";

/** A `<style>` that says what WinUI cannot, with a line per problem. */
class RefusedSheetError extends Error {}

// A component of a package that was installed again elsewhere keeps the id it was first served by.
function sourceOf(file: string) {
  return readFileSync(fileNow(file), "utf8");
}

function withoutStyle(source: string) {
  return source.replace(styleBlocks, STYLE_OPENING);
}

function isComponentId(id: string) {
  return id.endsWith(SVELTE_EXTENSION) && !id.includes(QUERY_START);
}

function isSheetId(id: string) {
  return id.endsWith(`${SVELTE_EXTENSION}${SHEET_SUFFIX}`) || id.endsWith(`${CSS_EXTENSION}${SHEET_SUFFIX}`);
}

// A `.css` a component imports is a sheet of the window, not a file for a
// browser to inject, so the import becomes the sheet module's.
function withSharedSheets(code: string) {
  return code.replace(sharedImport, (_, keyword: string, quote: string, specifier: string) => `${keyword}${quote}${specifier}${SHEET_SUFFIX}${quote}`);
}

/**
 * The Vite plugin that turns every component's `<style>` into the module that
 * registers its WinUI Styles. For `Card.svelte` it adds
 * `import "Card.svelte-winui-css.js"` to the compiled component; that module
 * is the translated sheet (see `sheet-module.ts`). Editing a `<style>`
 * reloads that module as well (`hotUpdate`), so the open window restyles in
 * place.
 *
 * `compilerOptions` must be the ones the component is compiled with (its
 * `rootDir` sets the scoping class both agree on):
 *
 *   plugins: [svelte({ compilerOptions }), winuiCss({ root, compilerOptions })]
 */
export function winuiCss(options: WinuiCssOptions) {
  const resources = loadWinuiCatalogue();
  const runtimeModule = options.runtimeModule ?? DEFAULT_RUNTIME_MODULE;
  let root = options.root ?? "";
  let isServing = false;
  function isReported() {
    const isAlwaysReported = options.onError === "report";
    const isReportedWhenServing = options.onError === "report-when-serving" && isServing;
    return isAlwaysReported || isReportedWhenServing;
  }

  // A sheet's id: its file, relative to the root.
  function sheetIdOf(file: string) {
    return path.relative(root, file).replaceAll("\\", "/");
  }

  // The module of a component's sheet; throws a RefusedSheetError for a style WinUI cannot say.
  function compiledSheet({ filename, warn }: {
    filename: string;
    warn: (message: string) => void;
  }) {
    const source = sourceOf(filename);
    const problems = validateComponent({
      source,
      filename,
      resources,
      sheetId: sheetIdOf(filename),
      compilerOptions: options.compilerOptions
    });
    for (const problem of problems.filter(item => item.severity === SEVERITY_WARNING)) {
      warn(formatValidation(problem));
    }

    const errors = problems.filter(item => item.severity === SEVERITY_ERROR);
    if (errors.length > 0) {
      throw new RefusedSheetError(errors.map(formatValidation).join("\n"));
    }

    try {
      const module = compileSheetModule({
        filename,
        source,
        sheetId: sheetIdOf(filename),
        resources,
        runtimeModule,
        compilerOptions: options.compilerOptions,
        hotRoot: root
      });
      for (const diagnostic of module?.diagnostics ?? []) {
        warn(formatDiagnostic(diagnostic));
      }

      return module === null ? EMPTY_SHEET : module.code;
    } catch (error) {
      throw error instanceof SheetError ? new RefusedSheetError(error.message) : error;
    }
  }

  // The stylesheets each sheet module was made from beside its own file, by the module's id.
  const imported = new Map<string, ReadonlySet<string>>();

  // Keeps the stylesheets a sheet imports for `hotUpdate`, and has Vite watch them; a missing one too, for when it is there.
  function followImports({ id, reads, watch }: {
    id: string;
    reads: Iterable<string>;
    watch: (file: string) => void;
  }) {
    const files = new Set(reads);
    imported.set(id, files);
    for (const file of files) {
      watch(file);
    }
  }

  // The files a component's `<style>` imports, told by its translation, which the compile that follows reads again.
  function importsOf(filename: string) {
    try {
      return translateComponent({
        filename,
        source: sourceOf(filename),
        sheetId: sheetIdOf(filename),
        resources,
        compilerOptions: options.compilerOptions
      })?.reads.keys() ?? [];
    } catch {
      // Svelte reports a component it cannot compile
      return [];
    }
  }

  // Whether an open window would lose a saved style to one WinUI cannot say:
  // it keeps the sheet it has, and the line on stderr says why.
  function isRefused(filename: string) {
    if (!isReported()) {
      return false;
    }

    try {
      compiledSheet({
        filename,
        warn() {}
      });
      return false;
    } catch (error) {
      if (!(error instanceof RefusedSheetError)) {
        throw error;
      }

      process.stderr.write(`${error.message}\n${sheetIdOf(filename)}: the window keeps the styles it had\n`);
      return true;
    }
  }

  // Each component as last compiled, less its <style> blocks.
  const withoutStyles = new Map<string, string>();
  return {
    name: PLUGIN_NAME,
    enforce: "post",
    configResolved(config) {
      root = options.root ?? config.root;
      isServing = config.command === "serve";
    },
    transform(code, id) {
      const isBuiltSheet = isSheetId(id) && !isServing;
      if (isBuiltSheet) {
        for (const { fileName, file } of imagesOfSheet({
          code,
          root
        })) {
          this.emitFile({
            type: "asset",
            fileName,
            source: readFileSync(file)
          });
        }
      }

      if (!isComponentId(id)) {
        return null;
      }

      const source = sourceOf(id);
      withoutStyles.set(id, withoutStyle(source));
      const shared = withSharedSheets(code);
      const hasStyle = source.includes(STYLE_OPENING) || markupStyleProperties(source).length > 0;
      if (!hasStyle) {
        return shared === code ? null : {
          code: shared,
          map: null
        };
      }

      const prune = isServing ? `${componentPrune({
        sheetId: sheetIdOf(id),
        runtimeModule
      })}\n` : "";
      return {
        code: `${shared}\nimport ${JSON.stringify(`${id}${SHEET_SUFFIX}`)};\n${prune}`,
        map: null
      };
    },
    // The sheet module is not the component's file, so a change to the
    // component does not reach it by itself. A change to the <style> alone is
    // the sheet's: the component is left running, with its state, and its live
    // elements restyle.
    hotUpdate({ type, file, modules }) {
      // A deleted component has no sheet to register again: its rules stay until
      // the module that holds it goes, and its importers learn of the deletion from Vite.
      const isDeleted = type === "delete";
      if (isDeleted) {
        withoutStyles.delete(file);
        return modules.filter(module => module.id === null || !isSheetId(module.id));
      }

      const isSharedFile = file.endsWith(CSS_EXTENSION);
      const sharedSheet = isSharedFile ? this.environment.moduleGraph.getModuleById(`${file}${SHEET_SUFFIX}`) : undefined;
      const importers = isSharedFile ? [...imported].filter(([, files]) => files.has(file)).map(([id]) => id) : [];
      const isSheetOrImported = sharedSheet !== undefined || importers.length > 0;
      if (isSheetOrImported) {
        // A component whose style the change breaks keeps the one it has
        const restyled = importers.filter(id => id.endsWith(SHARED_SHEET_ENDING) || !isRefused(id.slice(0, -SHEET_SUFFIX.length)));
        const importing = restyled.flatMap(id => this.environment.moduleGraph.getModuleById(id) ?? []);
        return [...sharedSheet === undefined ? [] : [sharedSheet], ...importing];
      }

      const sheet = this.environment.moduleGraph.getModuleById(`${file}${SHEET_SUFFIX}`);
      const isSheetMissing = sheet === undefined;
      if (isSheetMissing) {
        return undefined;
      }

      const previous = withoutStyles.get(file);
      const current = withoutStyle(readFileSync(file, "utf8"));
      withoutStyles.set(file, current);
      const changedModules = previous === current ? [] : modules;
      return isRefused(file) ? [...changedModules] : [...changedModules, sheet];
    },
    // The import a component gets may be root-relative (`/window/a.svelte-winui-css.js`):
    // the sheet's id has to be the file's own path, which `load` reads.
    async resolveId(source, importer, resolveOptions) {
      if (!isSheetId(source)) {
        return null;
      }

      const component = source.slice(0, -SHEET_SUFFIX.length);
      const resolved = await this.resolve(component, importer, {
        ...resolveOptions,
        skipSelf: true
      });
      return resolved === null ? null : `${resolved.id}${SHEET_SUFFIX}`;
    },
    load(id) {
      if (!isSheetId(id)) {
        return null;
      }

      const filename = id.slice(0, -SHEET_SUFFIX.length);
      const watch = (file: string) => this.addWatchFile(file);
      watch(filename);
      const isSharedFile = filename.endsWith(CSS_EXTENSION);
      if (isSharedFile) {
        const { code, reads } = compileCssFileModule({
          filename,
          source: sourceOf(filename),
          sheetId: sheetIdOf(filename),
          resources,
          runtimeModule,
          hotRoot: root
        });
        followImports({
          id,
          reads: reads.keys(),
          watch
        });
        return code;
      }

      followImports({
        id,
        reads: importsOf(filename),
        watch
      });

      try {
        return compiledSheet({
          filename,
          warn: message => this.warn(message)
        });
      } catch (error) {
        const isRefusal = error instanceof RefusedSheetError;
        const isReportedRefusal = isRefusal && isReported();
        if (isReportedRefusal) {
          process.stderr.write(`${error.message}\n`);
          return EMPTY_SHEET;
        }

        if (isRefusal) {
          this.error(error.message);
        }

        throw error;
      }
    }
  } satisfies Plugin;
}
