import { freshImporter, importedFiles } from "./fresh-import.ts";
import { isPackageBuildFile } from "#src/vite/dev/live/package-build.js";
import { WINDOW_ENVIRONMENT, WORKER_ENVIRONMENT } from "#src/vite/plugins/plugin.js";
import { statSync } from "node:fs";
import path from "node:path";
import type { Plugin, ViteDevServer } from "vite";
import { z } from "zod";

/**
 * Keeps the server's compiler at the version of the package the window runs.
 * A rebuild of a linked checkout swaps into the window, but Node caches the
 * plugins that compile for it: the window would run today's runtime on what
 * the compiler of this morning made, and refuse the CSS only the new one
 * knows. So once a build has finished, a compiler whose files changed is
 * loaded anew, its hooks take the place of those the server runs, and every
 * module is compiled again, of which the window swaps the ones that differ.
 */
const COMPILER_PLUGIN_NAME = "winui-svelte:package-compiler";
const VERSION_QUERY = "winui-compiler";
const INSTALLED_FOLDER = "node_modules";
const installedModule = /[\\/]node_modules[\\/]/u;
const PLUGIN_ENTRY = path.join(import.meta.dirname, "..", "..", "plugins", `plugin${path.extname(import.meta.filename)}`);

const compilerSchema = z.object({
  winuiSvelte: z.custom<() => readonly Plugin[]>(value => typeof value === "function")
});

// The package's source swaps nothing, and an installed package changes only by
// a reinstall: neither is ever rebuilt under a running server.
function isRebuildable(entry: string) {
  const isInstalled = entry.split(path.sep).includes(INSTALLED_FOLDER);
  return !isInstalled && isPackageBuildFile({
    file: entry
  });
}

/**
 * Gives the plugins a server runs the hooks of the same plugins made anew.
 *
 * @returns What a running server cannot take, since Vite has already listed
 * its plugins and which hooks each one has.
 */
export function exchangeHooks({ running, fresh }: {
  readonly running: readonly Plugin[];
  readonly fresh: readonly Plugin[];
}) {
  const remaining = [...running];
  const missed: string[] = [];
  for (const plugin of fresh) {
    // Several plugins share a name, one per environment, in the same order
    const iTarget = remaining.findIndex(candidate => candidate.name === plugin.name);
    const [target] = iTarget === -1 ? [] : remaining.splice(iTarget, 1);
    if (target === undefined) {
      missed.push(plugin.name);
      continue;
    }

    const added = Object.keys(plugin).filter(key => !Object.hasOwn(target, key));
    missed.push(...added.map(key => `${plugin.name} ${key}`));
    Object.assign(target, plugin);
  }

  return missed;
}

// The app's and the package's modules are to be compiled again, and never a
// dependency's: the window evaluates again what the server has no compiled copy
// of, and a second Svelte runtime would no longer know the mounted components.
function forgetCompiled(server: ViteDevServer) {
  for (const name of [WINDOW_ENVIRONMENT, WORKER_ENVIRONMENT]) {
    const graph = server.environments[name]?.moduleGraph;
    for (const [id, module] of graph?.idToModuleMap ?? []) {
      if (!installedModule.test(id)) {
        graph?.invalidateModule(module);
      }
    }
  }
}

/** The server a compiler compiles for, and how one of its plugins learns that server's config. */
interface CompiledServer {
  readonly server: ViteDevServer;
  readonly configure: (plugin: Plugin) => Promise<void> | void;
}

/**
 * The compiler of the package a dev server runs on.
 *
 * @param entry - The module that exports `winuiSvelte`; the package's own by default.
 * @returns `plugin`, for the server, and `refresh`, to call once a build of
 * the package has finished and before the window asks for its modules again.
 */
export function packageCompiler({ entry = PLUGIN_ENTRY }: { readonly entry?: string } = {}) {
  // A server that restarts imports the app's config again, and gets the last compiler this imported
  const importAnew = freshImporter(VERSION_QUERY);
  let compiled: CompiledServer | undefined;
  // Node loaded the compiler some time after this thread began
  let loadedAt = performance.timeOrigin;
  let refreshing: Promise<void> | undefined;

  async function reload({ server, configure }: CompiledServer) {
    const files = [...importedFiles(entry)];
    const isChanged = files.some(file => statSync(file).mtimeMs >= loadedAt);
    if (!isChanged) {
      return;
    }

    const startedAt = Date.now();
    const imported = await importAnew({
      entry,
      files
    });
    const fresh = compilerSchema.parse(imported).winuiSvelte();
    loadedAt = startedAt;
    for (const plugin of fresh) {
      await configure(plugin);
    }

    const missed = exchangeHooks({
      running: server.config.plugins,
      fresh
    });
    if (missed.length > 0) {
      server.config.logger.warn(`the rebuilt compiler added ${missed.join(", ")}, which the dev server takes when it next starts`);
    }

    server.watcher.add(files);
    forgetCompiled(server);
    process.stderr.write("[vite] the package's compiler was rebuilt: the window's modules are compiled again\n");
  }

  const plugin: Plugin = {
    name: COMPILER_PLUGIN_NAME,
    configureServer(server) {
      if (!isRebuildable(entry)) {
        return;
      }

      compiled = {
        server,
        configure: candidate => {
          const hook = candidate.configResolved;
          return typeof hook === "function" ? hook.call(this, server.config) : hook?.handler.call(this, server.config);
        }
      };
      // Vite watches the modules it serves, and it serves few of these
      server.watcher.add([...importedFiles(entry)]);
    }
  };

  return {
    plugin,
    /** Loads the compiler anew if the build changed it; a compiler that fails to load leaves the one there was. */
    async refresh() {
      if (compiled === undefined) {
        return;
      }

      const { server } = compiled;
      refreshing ??= reload(compiled).catch((error: unknown) => {
        server.config.logger.error(`the rebuilt compiler did not load, and the one before it goes on: ${String(error)}`);
      }).finally(() => {
        refreshing = undefined;
      });
      await refreshing;
    }
  };
}
