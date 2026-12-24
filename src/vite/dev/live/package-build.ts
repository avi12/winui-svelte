import { isInsideFolder, packageFolders } from "#src/vite/hot-swap/package-folders.js";
import { existsSync } from "node:fs";
import path from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import type { Plugin } from "vite";

/**
 * The window takes a rebuild of the package it runs on (a linked checkout's
 * dist/) only once the build has finished, as one batch: a build writes its
 * files one by one, and a module evaluated from a half written dist/ mixes two
 * builds (it once loaded the sources as a second copy, which lost installed
 * state and wedged every later swap). Each write of a package file is held
 * instead of swapped; when the writes have stopped for a settle delay and the
 * build's stamp is back, the window revalidates once and swaps every changed
 * module together.
 */
const PACKAGE_BUILD_PLUGIN_NAME = "winui-svelte:package-build";

/**
 * Where `bun run build` (`scripts/pack/build.ts`) keeps its stamp, from the
 * package root: removed when a build starts, written once it has finished.
 */
export const BUILD_STAMP = path.join(".verify", "build-stamp");

/** How long the package's files must stay unwritten before the build counts as settled. */
export const BUILD_SETTLE_MILLISECONDS = 400;

// A build whose stamp never comes back failed: its half is never taken, and the
// window keeps the code it had until a later build finishes.
const BUILD_WAIT_LIMIT_MILLISECONDS = 600_000;

// A checkout builds with a stamp beside its build folder; an installed package
// has none, and only the settle delay applies.
function isBuildFinished(folder: string) {
  const root = path.dirname(folder);
  const isStamped = existsSync(path.join(root, path.dirname(BUILD_STAMP)));
  return !isStamped || existsSync(path.join(root, BUILD_STAMP));
}

/** Whether `file` is one of the package's built files. */
export function isPackageBuildFile({ file, folders = packageFolders }: {
  file: string;
  folders?: () => readonly string[];
}) {
  return folders().some(folder => isInsideFolder({
    file: path.resolve(file),
    folder
  }));
}

/**
 * Waits while a build of the package is under way (its stamp is gone), so
 * that nothing reads one of its files half written: a module fetched, an
 * external loaded, a revalidation's comparison. A build that never finishes
 * is waited for `BUILD_WAIT_LIMIT_MILLISECONDS` at most.
 */
export async function packageBuilt({ folders = packageFolders }: {
  folders?: () => readonly string[];
} = {}) {
  const started = Date.now();
  let isUnderWay = !folders().every(isBuildFinished);
  while (isUnderWay) {
    await sleep(BUILD_SETTLE_MILLISECONDS);
    isUnderWay = !folders().every(isBuildFinished) && Date.now() - started < BUILD_WAIT_LIMIT_MILLISECONDS;
  }
}

/** What `packageBuildBatch` and `packageBuildPlugin` take. */
interface PackageBuildOptions {
  /** Takes the finished build: the window revalidates and swaps what changed. */
  readonly onBuilt: (files: readonly string[]) => void;
  /** A build that never finished: its files are not taken. */
  readonly onAbandoned: (files: readonly string[]) => void;
  /** The package's build folders; the hot swap's own list by default. */
  readonly folders?: () => readonly string[];
}

/**
 * Holds the writes to the package's own files until the build that wrote them
 * has settled (`BUILD_SETTLE_MILLISECONDS`) and finished (`BUILD_STAMP`), then
 * calls `onBuilt` once for the whole batch.
 *
 * @returns `hold`, which says whether it held `file` (one of the package's).
 */
export function packageBuildBatch({ onBuilt, onAbandoned, folders = packageFolders }: PackageBuildOptions) {
  const pending = new Set<string>();
  const waiting = new Set<string>();
  let timer: NodeJS.Timeout | undefined;
  let firstWrite = 0;

  function folderOf(file: string) {
    return folders().find(folder => isInsideFolder({
      file,
      folder
    }));
  }

  function check() {
    timer = undefined;
    const files = [...pending];
    const isFinished = [...waiting].every(isBuildFinished);
    if (isFinished) {
      pending.clear();
      waiting.clear();
      onBuilt(files);
      return;
    }

    const isAbandoned = Date.now() - firstWrite > BUILD_WAIT_LIMIT_MILLISECONDS;
    if (isAbandoned) {
      pending.clear();
      waiting.clear();
      onAbandoned(files);
      return;
    }

    timer = setTimeout(check, BUILD_SETTLE_MILLISECONDS).unref();
  }

  function hold(file: string) {
    const folder = folderOf(path.resolve(file));
    if (folder === undefined) {
      return false;
    }

    if (pending.size === 0) {
      firstWrite = Date.now();
    }

    pending.add(file);
    waiting.add(folder);
    clearTimeout(timer);
    timer = setTimeout(check, BUILD_SETTLE_MILLISECONDS).unref();
    return true;
  }

  return {
    hold,
    /** Drops what is held, as the server closes. */
    close() {
      clearTimeout(timer);
    }
  };
}

/** Holds the swaps of `environment` to the package's own files as one batch per build (`packageBuildBatch`). */
export function packageBuildPlugin({ environment, ...options }: PackageBuildOptions & {
  /** The module environment whose swaps are held. */
  readonly environment: string;
}) {
  const batch = packageBuildBatch(options);
  const plugin: Plugin = {
    name: PACKAGE_BUILD_PLUGIN_NAME,
    enforce: "pre",
    applyToEnvironment: candidate => candidate.name === environment,
    // Last, since a plugin before it may name more modules for the file (a component's sheet)
    hotUpdate: {
      order: "post",
      handler: ({ file }) => batch.hold(file) ? [] : undefined
    },
    buildEnd() {
      batch.close();
    }
  };
  return plugin;
}
