import { dotnetRebuilder } from "./dotnet-rebuild.ts";
import { EXTERNAL_VERSION_QUERY, LiveEvent } from "./events.ts";
import { readdirSync, statSync, watch } from "node:fs";
import type { FSWatcher } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { Plugin } from "vite";

/**
 * The dev server's half of what no module graph covers: dependencies,
 * externalized files (bindings, linked packages, native modules) and assets.
 */
const SETTLE_MILLISECONDS = 500;
const DEPENDENCY_FILES = new Set(["package.json", "bun.lock", "bun.lockb", "pnpm-lock.yaml", "package-lock.json", "yarn.lock"]);
const LOADED_BY_NODE = /\.(?:[cm]?js|json|node)$/u;
const ASSET = /\.(?:png|jpe?g|gif|bmp|ico|tiff?|webp|svg)$/iu;

function settled(run: () => void) {
  let timer: NodeJS.Timeout | undefined;
  return () => {
    clearTimeout(timer);
    timer = setTimeout(run, SETTLE_MILLISECONDS);
  };
}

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
  const watchers = new Map<string, FSWatcher>();
  const notify = settled(changed);

  return {
    versioned(url: string) {
      if (!url.startsWith("file:")) {
        return url;
      }

      const folder = path.dirname(fileURLToPath(url));
      const stamp = stampOf(folder);
      if (!watchers.has(folder)) {
        const watcher = watch(folder, (_event, name) => {
          if (LOADED_BY_NODE.test(name ?? "")) {
            notify();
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
 * Restarts the server in place when the dependencies change (its resolver
 * caches them; the window's process and port stay), and tells the window of a
 * changed asset.
 */
export function liveFilesPlugin() {
  return {
    name: "winui-svelte:live-files",
    configureServer(server) {
      const { root } = server.config;
      const restart = settled(() => {
        server.restart().catch((error: unknown) => server.config.logger.error(String(error)));
      });
      const manifest = path.join(root, "package.json");
      const rebuild = dotnetRebuilder({
        root,
        report: line => server.config.logger.error(line),
        rebuilt: assembly => server.environments["winui"]?.hot.send(LiveEvent.DOTNET, assembly)
      });
      for (const event of ["add", "change", "unlink"] as const) {
        server.watcher.on(event, file => {
          const isDependencies = DEPENDENCY_FILES.has(path.basename(file)) && path.dirname(path.resolve(file)) === path.dirname(manifest);
          if (isDependencies) {
            restart();
          }

          rebuild(path.resolve(file));

          if (ASSET.test(file)) {
            server.environments["winui"]?.hot.send(LiveEvent.ASSET, path.resolve(file));
          }
        });
      }
    }
  } satisfies Plugin;
}
