import type { ExternalUse } from "./collect.ts";
import { EXTERNALS_FOLDER, RUNNER_FOLDER } from "./manifest.ts";
import { ecmascriptSyntax } from "#src/vite/ecmascript/plugins.js";
import { ADDON_MODULE, NATIVE_MODULE } from "#src/vite/plugins/externals.js";
import { COMMON_JS_EXPORTS, ModuleType } from "#src/vite/dev/live/module-type.js";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { InlineConfig } from "vite";
import { build } from "vite";

/**
 * Ships the external modules of a runner format: the files the dev server
 * leaves to Node (dependencies, bindings) are bundled as the production
 * bundle bundles them, one entry each, sharing their chunks; the native
 * module and the package's addons stay imports of their names, which resolve
 * to the copies the runtime kit writes beside the bundle.
 */

const FACADE_PREFIX = "\0winui-external:";
const ENTRY_PREFIX = "external-";
const EXTENSION = ".mjs";
const DEFAULT_EXPORT = "default";

function isNativeSpecifier(specifier: string) {
  return NATIVE_MODULE.test(specifier) || ADDON_MODULE.test(specifier);
}

// The module the facade re-exports: a native module by its name, the rest by their files
function sourceOf({ url, use }: { readonly url: string; readonly use: ExternalUse }) {
  const native = [...use.specifiers].find(isNativeSpecifier);
  return native ?? fileURLToPath(url).replaceAll("\\", "/");
}

/**
 * The module standing in for an external: what the thread imports from it.
 * An ES module's names follow from `export *`; a bundle cannot list a
 * CommonJS module's, so its exports object is re-exported as Node's own
 * namespace of it names it (`module.exports`), and the module runner reads
 * the names from it (`SwappableEvaluator`), whether the thread imports them by
 * name or as a namespace (a dynamic `import()`).
 */
function facadeOf({ url, use }: { readonly url: string; readonly use: ExternalUse }) {
  const source = JSON.stringify(
    sourceOf({
      url,
      use
    })
  );
  const isCommonJs = use.type === ModuleType.COMMON_JS;
  const hasDefault = isCommonJs || use.names.has(DEFAULT_EXPORT);
  const lines = [
    ...isCommonJs ? [`export { default as ${JSON.stringify(COMMON_JS_EXPORTS)} } from ${source};`] : [`export * from ${source};`],
    ...hasDefault ? [`export { default } from ${source};`] : []
  ];
  return `${lines.join("\n")}\n`;
}

/**
 * Bundles a thread's external modules into the runner format's folder.
 *
 * @returns Where each external's copy is, by the URL the dev server gives it, relative to the runner format's folder.
 */
export async function bundleExternals({ root, outDirectory, uses }: {
  readonly root: string;
  readonly outDirectory: string;
  readonly uses: Map<string, ExternalUse>;
}) {
  const entries = [...uses].map(([url, use], i) => ({
    url,
    name: `${ENTRY_PREFIX}${i}`,
    facade: facadeOf({
      url,
      use
    })
  }));
  if (entries.length === 0) {
    return {};
  }

  const facades = new Map(entries.map(entry => [`${FACADE_PREFIX}${entry.name}`, entry.facade]));
  const config: InlineConfig = {
    configFile: false,
    root,
    logLevel: "warn",
    plugins: [
      {
        name: "winui-svelte:external-facades",
        resolveId: id => facades.has(id) ? id : undefined,
        load: id => facades.get(id)
      },
      ...ecmascriptSyntax()
    ],
    ssr: {
      noExternal: true
    },
    build: {
      ssr: true,
      outDir: path.join(outDirectory, RUNNER_FOLDER, EXTERNALS_FOLDER),
      emptyOutDir: true,
      target: "node24",
      rollupOptions: {
        external: [NATIVE_MODULE, ADDON_MODULE],
        input: Object.fromEntries(entries.map(entry => [entry.name, `${FACADE_PREFIX}${entry.name}`])),
        output: {
          format: "es",
          entryFileNames: `[name]${EXTENSION}`,
          chunkFileNames: `chunks/[name]-[hash]${EXTENSION}`
        }
      }
    }
  };
  await build(config);
  return Object.fromEntries(entries.map(entry => [entry.url, `${EXTERNALS_FOLDER}/${entry.name}${EXTENSION}`]));
}
