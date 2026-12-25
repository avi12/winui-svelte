import { withAttachedOwners } from "#src/vite/compile/attached-owners.js";
import { withElementAnimation, withElementStyling } from "#src/vite/compile/compile.js";
import { refuseInstanceUsing } from "#src/vite/ecmascript/instance-using.js";
import { acceptUsing } from "#src/vite/ecmascript/using-syntax.js";
import { isPatchedRuntime, patchSvelteRuntime } from "#src/vite/runtime/runtime-patch.js";
import { scopedMarkup } from "#src/css/runtime/sheets/sheet-module.js";
import { winuiDiagnostics } from "#src/css/validate/preprocess.js";
import type { CompileOptions, ModuleCompileOptions } from "svelte/compiler";
import { compile, compileModule } from "svelte/compiler";
import type { Plugin, Rollup } from "vite";
import { componentStatePlugin, keptStateSettings } from "./component-state/plugin.ts";
import { withComponentSites } from "./component-sites.ts";

/**
 * Compiles `.svelte` components and `.svelte.js` / `.svelte.ts` runes modules
 * with Svelte's own compiler, in place of `@sveltejs/vite-plugin-svelte`:
 * the window needs the compile and Svelte's hot module replacement, and not
 * that package's preprocessors, CSS handling or SSR (a component's `<style>`
 * is the WinUI sheet `css/vite.ts` makes).
 */
const SVELTE_PLUGIN_NAME = "winui-svelte:svelte";

const EDITOR_PLUGIN_NAME = "vite-plugin-svelte:config";
const COMPONENT_PATTERN = /\.svelte$/u;
const MODULE_PATTERN = /\.svelte\.[jt]s$/u;
const SERVE_COMMAND = "serve";

interface CompiledSourceMap {
  version: number;
  file?: string;
  sources: string[];
  sourcesContent?: (string | null)[];
  names: string[];
  mappings: string;
}

// Svelte types its map with its own magic-string class, which the emitted .d.ts
// could not name; the plain fields are all Vite reads.
function plainSourceMap({ version, file, sources, sourcesContent, names, mappings }: CompiledSourceMap) {
  return {
    version,
    ...file === undefined ? {} : { file },
    sources,
    ...sourcesContent === undefined ? {} : { sourcesContent },
    names,
    mappings
  };
}

interface SvelteDiagnostic {
  code?: string;
  filename?: string;
  start?: {
    line: number;
    column: number;
  };
  frame?: string;
}

// A Svelte compile error as Vite prints one: its file, line and column, and
// the lines around it.
function viteErrorOf({ error, id }: {
  error: Error & SvelteDiagnostic;
  id: string;
}) {
  const { start, frame, code } = error;
  return Object.assign(error, {
    id,
    plugin: SVELTE_PLUGIN_NAME,
    frame,
    code,
    loc: start ? {
      file: id,
      line: start.line,
      column: start.column
    } : undefined
  });
}

function isFailure(value: unknown): value is Error & SvelteDiagnostic {
  return value instanceof Error;
}

function reportWarnings({ context, warnings, filename }: {
  context: Rollup.TransformPluginContext;
  warnings: readonly {
    message: string;
    code: string;
    start?: {
      line: number;
      column: number;
    } | undefined;
  }[];
  filename: string;
}) {
  for (const warning of warnings) {
    context.warn({
      message: warning.message,
      code: warning.code,
      id: filename,
      ...warning.start && {
        loc: {
          file: filename,
          line: warning.start.line,
          column: warning.start.column
        }
      }
    });
  }
}

function failureOf({ error, filename }: {
  error: unknown;
  filename: string;
}) {
  return isFailure(error) ? viteErrorOf({
    error,
    id: filename
  }) : error;
}

function pathOf(id: string) {
  return id.replace(/[?#].*$/u, "");
}

/**
 * The Vite plugins that compile Svelte files: components, and the runes
 * modules Vite has already turned from TypeScript into JavaScript. Svelte's
 * runtime is read with the package's event edits.
 *
 * @param options - What every component is compiled with.
 * @returns The plugins, hot-reloading in `serve` and compiled for production
 * in `build`, the last of them telling editors the project's Svelte options;
 * and the plugin that keeps component state, which goes after the hot swap's,
 * so the hot swap reads the code the compiler wrote, not the keepers' wrapping.
 */
export function svelteCompiler(options: CompileOptions) {
  let isDevelopment = false;
  let isServing = false;
  const settings = keptStateSettings();
  const components = {
    name: SVELTE_PLUGIN_NAME,
    enforce: "pre",
    configResolved(config) {
      isDevelopment = !config.isProduction;
      isServing = config.command === SERVE_COMMAND;
      settings.configure(config);
    },
    async transform(code, id) {
      const filename = pathOf(id);
      if (isPatchedRuntime(filename)) {
        const patched = patchSvelteRuntime({
          filename,
          source: code,
          swapModule: await settings.swapModule()
        });
        return patched === code ? null : patched;
      }

      const isComponent = COMPONENT_PATTERN.test(filename) && id === filename;
      if (!isComponent) {
        return null;
      }

      acceptUsing();
      try {
        refuseInstanceUsing({
          source: code,
          filename
        });
        const markup = scopedMarkup({
          source: code,
          file: filename,
          filename,
          rootDir: options.rootDir
        });
        const { js, warnings } = compile(markup, {
          ...options,
          dev: isDevelopment,
          hmr: isDevelopment && isServing,
          css: "external",
          filename
        });
        reportWarnings({
          context: this,
          warnings,
          filename
        });
        const compiled = withAttachedOwners({
          source: code,
          code: withElementStyling({
            filename,
            source: code,
            code: withElementAnimation({
              source: code,
              code: js.code,
              isComponent: true
            })
          })
        });
        return {
          code: await settings.isKeptIn(filename) ? withComponentSites({
            markup,
            code: compiled
          }) : compiled,
          map: plainSourceMap(js.map)
        };
      } catch (error) {
        throw failureOf({
          error,
          filename
        });
      }
    }
  } satisfies Plugin;
  const modules = {
    name: `${SVELTE_PLUGIN_NAME}-modules`,
    transform(code, id) {
      const filename = pathOf(id);
      const isModule = MODULE_PATTERN.test(filename) && id === filename;
      if (!isModule) {
        return null;
      }

      const moduleOptions: ModuleCompileOptions = {
        generate: "client",
        dev: isDevelopment,
        filename,
        ...options.rootDir === undefined ? {} : { rootDir: options.rootDir }
      };
      acceptUsing();
      try {
        const { js, warnings } = compileModule(code, moduleOptions);
        reportWarnings({
          context: this,
          warnings,
          filename
        });
        return {
          code: withElementAnimation({
            source: code,
            code: js.code,
            isComponent: false
          }),
          map: plainSourceMap(js.map)
        };
      } catch (error) {
        throw failureOf({
          error,
          filename
        });
      }
    }
  } satisfies Plugin;
  // The Svelte language server (the editor, svelte-check) reads a project's
  // Svelte options from a Vite plugin of this name; without one it reports
  // that the project has no Svelte configuration. It also reads the preprocessor
  // and the warning filter that make WinUI's CSS dialect a language to it.
  // Made when they are read, as the editor's setup loads the compiler it
  // `require`s, which a dev server or a build never needs.
  const editor = {
    name: EDITOR_PLUGIN_NAME,
    api: {
      get options() {
        const diagnostics = winuiDiagnostics();
        return {
          preprocess: [diagnostics.preprocess],
          compilerOptions: {
            css: "external",
            warningFilter: diagnostics.warningFilter
          }
        };
      }
    }
  } satisfies Plugin;
  return {
    plugins: [components, modules, editor],
    stateKeeping: componentStatePlugin(settings)
  };
}
