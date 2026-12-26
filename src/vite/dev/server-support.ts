import { manifestFolderAbove } from "./live/dependencies/package-identity.ts";
import path from "node:path";
import type { HotPayload, Plugin } from "vite";

// Folders that hold no source the window loads, at any depth under the root
// (build output, cargo's target of a Tauri app's src-tauri, caches and
// coverage, the restored Windows App SDK, git worktrees of other branches,
// whether in .worktrees or in the .claude folder an agent session makes). The
// watcher opens a handle per file it finds: a Tauri app's target alone is
// tens of thousands of handles and hundreds of megabytes, and on a root with
// worktrees it is minutes of the server thread, in which no module is served.
const UNWATCHED_FOLDERS = [
  "dist", "target", ".cache", "coverage", ".winapp", ".worktrees", ".claude", ".verify", ".fallow", ".idea"
];

// The watcher's ignore patterns for a root: each unwatched folder at any depth
// under it. Anchored to the root, so a root that itself sits in one of these
// folders (a git worktree) is still watched.
/** The watcher's ignore patterns for a root: each unwatched folder at any depth under it. */
export function unwatchedPatterns(root: string) {
  const base = root.replaceAll(path.sep, "/");
  return UNWATCHED_FOLDERS.flatMap(folder => [`${base}/${folder}/**`, `${base}/**/${folder}/**`]);
}

// Vite asks for some full reloads without naming a file (a changed
// tsconfig.json); it does so while its watcher is still reporting the change.
/** Names the file of a reload Vite asks for without naming one. */
export function reloadCause() {
  let changed: string | undefined;
  function record(file: string) {
    changed = file;
    queueMicrotask(() => {
      changed = undefined;
    });
  }

  return {
    plugin: {
      name: "winui-svelte:reload-cause",
      configureServer({ watcher }) {
        // Ahead of Vite's own listeners, which send the reload at once
        for (const event of ["add", "change", "unlink"] as const) {
          watcher.prependListener(event, record);
        }
      }
    } satisfies Plugin,
    named(payload: HotPayload) {
      const file = changed;
      const isUnnamed = payload.type === "full-reload" && payload.triggeredBy === undefined;
      const isKept = !isUnnamed || file === undefined;
      if (isKept) {
        return payload;
      }

      return {
        ...payload,
        triggeredBy: file
      };
    }
  };
}


/** Says on stderr what a step of the server that nothing awaits ended with. */
export function reportError(error: unknown) {
  process.stderr.write(`[vite] ${String(error)}\n`);
}

/** The folder of the app's manifest, which the dependencies it declares are installed beside. */
export function manifestFolderOf(root: string) {
  return manifestFolderAbove(root) ?? root;
}

/** Says that a package build that wrote `files` never finished. */
export function onAbandoned(files: readonly string[]) {
  process.stderr.write(
    `[vite] the package build that wrote ${files.length} file(s) never finished: the threads keep the code they had until a build finishes\n`
  );
}
