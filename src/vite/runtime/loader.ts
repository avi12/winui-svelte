import type { CompileOptions } from "#src/vite/compile/compile.js";
import { compileSvelte, isSvelteFile } from "#src/vite/compile/compile.js";
import { isPatchedRuntime, patchSvelteRuntime } from "./runtime-patch.ts";
import { resolveSvelte } from "./svelte-resolve.ts";
import { isBun } from "#src/runtime/runtime-engine.js";
import { readFileSync } from "node:fs";
import type { RegisterHooksOptions } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

/** What the hooks read Svelte's runtime for. */
interface RuntimeOptions {
  /** Whether a hot update keeps a component's state, as under a dev server (for a test). */
  readonly isKeepingState?: boolean;

  /** Whether the components in a saved one move; false for what `dev.componentMoves: false` does. */
  readonly isMoving?: boolean;
}

function swapModule({ isKeepingState = false, isMoving = true }: { readonly [Key in keyof RuntimeOptions]: RuntimeOptions[Key] | undefined }) {
  return isKeepingState ? new URL(`../../dev/component-swap/${isMoving ? "index" : "state-only"}${path.extname(import.meta.filename)}`, import.meta.url).href : undefined;
}

/**
 * Node module hooks that run `.svelte` files from source: Svelte resolves to
 * its browser build, the one that mounts components, and a `.svelte` file is
 * compiled as it loads, and the files of Svelte's runtime the package reads
 * with edits are edited (`runtime-patch.ts`). The window itself runs from
 * source through the Vite dev server instead (`server.ts`).
 *
 * @param options - What each component is compiled with (for a test, the module that turns on transitions), and how Svelte's runtime is read.
 */
export function svelteHooks({ isKeepingState, isMoving, ...options }: CompileOptions & RuntimeOptions = {}) {
  const hooks: RegisterHooksOptions = {
    resolve: resolveSvelte,
    load(url, context, nextLoad) {
      if (!isSvelteFile(url)) {
        const loaded = nextLoad(url, context);
        const isPatched = isPatchedRuntime(url) && loaded.source != null;
        return isPatched ? {
          ...loaded,
          source: patchSvelteRuntime({
            filename: url,
            source: String(loaded.source),
            swapModule: swapModule({
              isKeepingState,
              isMoving
            })
          })
        } : loaded;
      }

      const filename = fileURLToPath(url);
      return {
        format: "module",
        source: compileSvelte({
          filename,
          source: readFileSync(filename, "utf8"),
          options
        }),
        shortCircuit: true
      };
    }
  };
  return hooks;
}

function registerBunPlugin({ isKeepingState, isMoving, ...options }: CompileOptions & RuntimeOptions) {
  const swap = swapModule({
    isKeepingState,
    isMoving
  });
  Bun.plugin({
    name: "winui-svelte",
    setup(build) {
      build.onLoad({ filter: /\.svelte(?:\.[^/\\]*[jt]s)?$/u }, ({ path: filename }) => ({
        contents: compileSvelte({
          filename,
          source: readFileSync(filename, "utf8"),
          options
        }),
        loader: "js"
      }));
      build.onLoad({ filter: /[\\/]node_modules[\\/].*svelte[\\/]src[\\/].*\.js$/u }, ({ path: filename }) => {
        const source = readFileSync(filename, "utf8");
        const contents = isPatchedRuntime(filename) ? patchSvelteRuntime({
          filename,
          source,
          swapModule: swap === undefined ? undefined : fileURLToPath(swap)
        }) : source;
        return {
          contents,
          loader: "js"
        };
      });
    }
  });
}

/**
 * Lets the running process import `.svelte` files from source, under either
 * runtime: Node.js gets `svelteHooks()` registered, Bun a plugin doing the
 * same. Call it before the first component is imported. Bun resolves Svelte to
 * its browser build only when started with `--conditions=browser`.
 *
 * @param options - What each component is compiled with (for a test, the module that turns on transitions), and how Svelte's runtime is read.
 */
export function registerSvelte(options: CompileOptions & RuntimeOptions = {}) {
  // The styling module of this same tree (source or built), so it installs into the renderer the process runs
  const withStyling = {
    stylingRuntime: new URL(`../../css/element-styling${path.extname(import.meta.filename)}`, import.meta.url).href,
    ...options
  };
  if (isBun()) {
    registerBunPlugin(withStyling);
    return;
  }

  process.getBuiltinModule("node:module").registerHooks(svelteHooks(withStyling));
}
