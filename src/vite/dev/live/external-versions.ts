import { briefAnswers } from "./brief-answers.ts";
import { installedRootOf, manifestAt } from "./dependencies/package-identity.ts";
import { stampOfVersion, withQuery } from "./external-query.ts";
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
export type ExternalVersionsSnapshot = readonly (readonly [string, FirstServed])[];

/** A file as it was when its url was first served. */
export interface FirstServed {
  readonly stamp: number;
  /** The version of the installed package it is in. */
  readonly version: string | undefined;
}

/** Follows the files Node loads itself, and versions the URL of one that changed. */
export function externalVersions(changed: (folders: ReadonlySet<string>) => void) {
  const first = new Map<string, FirstServed>();
  const versions = briefAnswers(root => manifestAt(root)?.version);
  // A folder a reinstall emptied has no stamp
  const stamps = briefAnswers(folder => existsSync(folder) ? stampOf(folder) : undefined);
  const watchers = new Map<string, FSWatcher>();
  // A folder that was only touched (a scan, a read) is not a change: only a stamp or a version that differs from the first one served is
  function hasChanged(folder: string) {
    const stamp = stampOf(folder);
    return [...first].some(([url, served]) => {
      const file = url.startsWith("file:") ? fileURLToPath(url) : "";
      const isInFolder = path.dirname(file) === folder;
      const root = installedRootOf(file);
      const version = root === null ? undefined : manifestAt(root)?.version;
      return isInFolder && (stamp !== served.stamp || version !== served.version);
    });
  }

  const notify = coalesce<string>({
    delay: SETTLE_MILLISECONDS,
    flush(folders) {
      const real = new Set([...folders].filter(folder => existsSync(folder) ? hasChanged(folder) : true));
      if (real.size > 0) {
        changed(real);
      }
    }
  }).add;

  return {
    versioned(url: string) {
      if (!url.startsWith("file:")) {
        return url;
      }

      const file = fileURLToPath(url);
      const folder = path.dirname(file);
      const root = installedRootOf(file);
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

      const version = root === null ? undefined : versions.answer(root);
      const original = first.get(url) ?? {
        stamp,
        version
      };
      first.set(url, original);

      // Another version of a package is new in all of its files, whatever their times say (npm packs each with the same one)
      if (version !== undefined && version !== original.version) {
        return withQuery({
          url,
          stamp: stampOfVersion(version)
        });
      }

      return stamp === original.stamp ? url : withQuery({
        url,
        stamp
      });
    },
    /** What each url was first served as, which no version of it is told apart from. */
    snapshot() {
      return [...first] satisfies ExternalVersionsSnapshot;
    },
    /** Takes over what another server knew, so that the urls it served keep their versions. */
    restore(snapshot: ExternalVersionsSnapshot) {
      for (const [url, served] of snapshot) {
        first.set(url, served);
      }
    },
    close() {
      for (const watcher of watchers.values()) {
        watcher.close();
      }
    }
  };
}
