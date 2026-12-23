import { briefAnswers } from "./brief-answers.ts";
import { EXTERNAL_VERSION_QUERY, LiveEvent } from "./events.ts";
import { changeRouter } from "./route-change.ts";
import { applyPlan } from "#src/vite/dev/swap/plan/apply-plan.js";
import { planSwap } from "#src/vite/dev/swap/plan/plan-swap.js";
import { SwapResultKind } from "#src/vite/dev/swap/state/swap-result.js";
import type { SwapEvent } from "#src/vite/dev/swap/state/swap-state.js";
import { SwapEventKind } from "#src/vite/dev/swap/state/swap-state.js";
import { coalesce } from "#src/vite/dev/swap/timing/coalesce.js";
import { lazy } from "#src/vite/dev/swap/timing/lazy.js";
import { existsSync, readdirSync, statSync, watch } from "node:fs";
import type { FSWatcher } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { Plugin } from "vite";

/**
 * The dev server's half of what no module graph covers: dependencies,
 * externalized files (bindings, linked packages, native modules) and assets.
 */
const SETTLE_MILLISECONDS = 500;
const LOADED_BY_NODE = /\.(?:[cm]?js|json|node)$/u;

// The newest write among the files Node may load from a folder: a loader that
// did not change is stale when the native module beside it did.
function stampOf(folder: string) {
  let newest = 0;
  for (const name of readdirSync(folder)) {
    if (!LOADED_BY_NODE.test(name)) {
      continue;
    }

    const stats = statSync(path.join(folder, name), { throwIfNoEntry: false });
    newest = Math.max(newest, Math.trunc(stats?.mtimeMs ?? 0));
  }

  return newest;
}

/** Follows the files Node loads itself, and versions the URL of one that changed. */
export function externalVersions(changed: () => void) {
  const first = new Map<string, number>();
  // A folder a reinstall emptied has no stamp
  const stamps = briefAnswers(folder => existsSync(folder) ? stampOf(folder) : undefined);
  const watchers = new Map<string, FSWatcher>();
  const notify = coalesce<string>({
    delay: SETTLE_MILLISECONDS,
    flush: changed
  }).add;

  return {
    versioned(url: string) {
      if (!url.startsWith("file:")) {
        return url;
      }

      const folder = path.dirname(fileURLToPath(url));
      const stamp = stamps.answer(folder);
      // Node holds what it loaded by this url from a folder that is gone.
      if (stamp === undefined) {
        return url;
      }

      if (!watchers.has(folder)) {
        const watcher = watch(folder, (_event, name) => {
          if (LOADED_BY_NODE.test(name ?? "")) {
            notify(folder);
          }
        });
        watcher.unref();
        watchers.set(folder, watcher);
      }

      const original = first.get(url) ?? stamp;
      first.set(url, original);
      return stamp === original ? url : `${url}?${EXTERNAL_VERSION_QUERY}=${stamp}`;
    },
    close() {
      for (const watcher of watchers.values()) {
        watcher.close();
      }
    }
  };
}

/**
 * Settles the changes into one plan (`planSwap`) and executes it: restarts the
 * server in place when the dependencies change (its resolver caches them; the
 * window's process and port stay), tells the window of a changed asset, and
 * rebuilds C# projects, loading that code on the first `.cs` change.
 */
export function liveFilesPlugin(dispatch: (event: SwapEvent) => void) {
  return {
    name: "winui-svelte:live-files",
    configureServer(server) {
      const { root } = server.config;
      const manifestFolder = path.dirname(path.join(root, "package.json"));
      const loadRebuilder = lazy(async () => {
        const { dotnetRebuilder } = await import("./dotnet-rebuild.ts");
        return dotnetRebuilder({
          root,
          report: line => server.config.logger.error(line),
          rebuilt: assembly => server.environments["winui"]?.hot.send(LiveEvent.DOTNET, assembly)
        });
      });
      const changes = coalesce<string>({
        delay: SETTLE_MILLISECONDS,
        flush(files) {
          dispatch({ kind: SwapEventKind.SETTLED });
          const plan = planSwap({
            changes: [...files],
            graph: {
              manifestFolder,
              isModule: file => (server.environments["winui"]?.moduleGraph.getModulesByFile(file)?.size ?? 0) > 0
            }
          });
          applyPlan({
            plan,
            shell: {
              report: line => server.config.logger.warn(line),
              noteRestart: reason => dispatch({
                kind: SwapEventKind.FINISHED,
                result: {
                  kind: SwapResultKind.RESTART,
                  reason
                }
              }),
              restartServer() {
                server.restart().catch((error: unknown) => server.config.logger.error(String(error)));
              },
              sendAsset: file => server.environments["winui"]?.hot.send(LiveEvent.ASSET, file),
              loadRebuilder
            }
          }).catch((error: unknown) => server.config.logger.error(String(error)));
        }
      });
      const route = changeRouter({
        sendAsset: file => server.environments["winui"]?.hot.send(LiveEvent.ASSET, file),
        rebuild(files) {
          loadRebuilder().then(rebuild => rebuild(files)).catch((error: unknown) => server.config.logger.error(String(error)));
        },
        later(file) {
          dispatch({ kind: SwapEventKind.CHANGED });
          changes.add(path.resolve(file));
        }
      });
      for (const event of ["add", "change", "unlink"] as const) {
        server.watcher.on(event, route);
      }
    }
  } satisfies Plugin;
}
