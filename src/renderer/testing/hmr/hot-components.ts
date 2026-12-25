import { WINUI_COMPILE_OPTIONS } from "#src/vite/compile/compile.js";
import { withComponentSites } from "#src/vite/plugins/component-sites.js";
import { rewriteStates } from "#src/vite/plugins/component-state/rewrite.js";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import type { Component } from "svelte";
import { compile } from "svelte/compiler";
import { parseAst } from "vite";
import { z } from "zod";

// Components as the dev server serves them, one module for each saved
// version, for the tests that swap them without a server or a window.

const KEEP_MODULE = new URL(`../../../dev/component-swap/keep${path.extname(import.meta.filename)}`, import.meta.url).href;
const SVELTE_IMPORT = /(?<before>\bfrom |^import )(?<quote>['"])(?<specifier>svelte(?:\/[^'"]*)?)\k<quote>/gmu;

const componentModule = z.object({
  default: z.custom<Component<Record<string, unknown>>>(value => typeof value === "function")
});
const hotRecord = z.object({
  update: z.custom<(incoming: unknown) => void>(value => typeof value === "function")
});

/**
 * Compiles versions of components into modules of a temporary folder.
 *
 * @returns `load` for a version's component, and `remove` for the folder.
 */
export function hotComponents() {
  const folder = mkdtempSync(path.join(tmpdir(), "winui-svelte-hot-"));
  writeFileSync(path.join(folder, "package.json"), JSON.stringify({ type: "module" }));
  let version = 0;
  return {
    /**
     * A version of a component, wrapped for hot updates.
     *
     * @param options - The component's file name, which its versions share, its source, and whether its state is kept, as `dev.componentState` says.
     */
    async load({ name, source, isKept = true }: {
      readonly name: string;
      readonly source: string;
      readonly isKept?: boolean;
    }) {
      const { js } = compile(source, {
        ...WINUI_COMPILE_OPTIONS,
        dev: true,
        hmr: true,
        css: "external",
        filename: path.join(folder, name)
      });
      const code = withComponentSites({
        markup: source,
        // The wrapper is made under Vite's hot context, which a plain module has none of
        code: js.code.replace("if (import.meta.hot) {", "{").replace("import.meta.hot.accept(", "(() => {})(")
      });
      const rewritten = isKept ? rewriteStates({
        code,
        program: parseAst(code),
        id: path.join(folder, name),
        runtimeImport: KEEP_MODULE,
        isComponent: true
      })?.code ?? code : code;
      version += 1;
      const file = path.join(folder, `${path.parse(name).name}-${version}.js`);
      writeFileSync(file, rewritten.replaceAll(SVELTE_IMPORT, (_statement, before: string, quote: string, specifier: string) => before + quote + import.meta.resolve(specifier) + quote));
      return componentModule.parse(await import(pathToFileURL(file).href)).default;
    },
    /** Deletes the modules. */
    remove() {
      rmSync(folder, {
        recursive: true,
        force: true
      });
    }
  };
}

/**
 * Swaps a new version of a component in, as its module does on a save.
 *
 * @param options - The version first mounted, the new one, and Svelte's `HMR` symbol.
 */
export function swapVersion({ mounted, next, hmrSymbol }: {
  readonly mounted: object;
  readonly next: object;
  readonly hmrSymbol: symbol;
}) {
  hotRecord.parse(Object.getOwnPropertyDescriptor(mounted, hmrSymbol)?.value).update(next);
}
