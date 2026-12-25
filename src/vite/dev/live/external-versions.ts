import { briefAnswers } from "./brief-answers.ts";
import { EXTERNAL_VERSION_QUERY } from "./events.ts";
import { coalesce } from "#src/vite/dev/swap/timing/coalesce.js";
import { existsSync, readdirSync, statSync, watch } from "node:fs";
import type { FSWatcher } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

/**
 * The files Node loads itself (bindings, linked packages, native modules),
 * each known by the url it was first served by.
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

/** What `externalVersions` knows, as plain data that a server in another thread is given (`restore`). */
type ExternalVersionsSnapshot = readonly (readonly [string, number])[];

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
    /** The stamp each url was first served at, which no version of it is told apart from. */
    snapshot() {
      return [...first] satisfies ExternalVersionsSnapshot;
    },
    /** Takes over what another server knew, so that the urls it served keep their versions. */
    restore(snapshot: ExternalVersionsSnapshot) {
      for (const [url, stamp] of snapshot) {
        first.set(url, stamp);
      }
    },
    close() {
      for (const watcher of watchers.values()) {
        watcher.close();
      }
    }
  };
}
