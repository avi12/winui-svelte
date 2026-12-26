import { incompleteFolder, readBuildManifest } from "./build-manifest.ts";
import { manifestAt } from "./package-identity.ts";
import { watch } from "node:fs";
import type { FSWatcher } from "node:fs";
import path from "node:path";
import { setTimeout as sleep } from "node:timers/promises";

/**
 * Whether an install is done. A package manager writes for tens of seconds
 * (the extraction of one package took 34 s), and the dev run must answer only
 * when what it reads is whole: a package that ships a build manifest is whole
 * when every file is at its size, any other when nothing was written in it for
 * a quiet while and its version reads the same twice.
 */
export const INSTALL_QUIET_MILLISECONDS = 1500;
const POLL_MILLISECONDS = 250;
const INSTALL_LIMIT_MILLISECONDS = 600_000;
// A package manager may fetch for a while before it writes anything
const START_LIMIT_MILLISECONDS = 60_000;
const DIST_FOLDER = "dist";

/** What `waitForInstall` takes. */
export interface InstallWait {
  /** The folders of the packages that may be written. */
  readonly roots: readonly string[];
  /** When something in a folder was last written, in the clock of `now`; 0 for never. */
  readonly lastWrite: (root: string) => number;
  /** Whether an install is known to be coming (a dependency was declared): nothing is whole before a write was seen, or `startLimitMilliseconds` passed. */
  readonly isExpected?: boolean;
  /** Whether the expected install is known to have written already, as by a file the app has loaded. */
  readonly isUnderway?: () => boolean;
  readonly startLimitMilliseconds?: number;
  /** Whether what the app declares is there; while a folder is being replaced it is in none of `roots`. */
  readonly isComplete?: () => boolean;
  /** Ends the wait, as the server closes. */
  readonly signal?: AbortSignal | undefined;
  readonly now?: () => number;
  readonly quietMilliseconds?: number;
  readonly pollMilliseconds?: number;
  readonly limitMilliseconds?: number;
}

/** Follows the writes under some folders, as an install makes them. */
export function followWrites(roots: readonly string[]) {
  const written = new Map<string, number>();
  const watchers: FSWatcher[] = [];
  for (const root of roots) {
    try {
      const watcher = watch(root, { recursive: true }, () => {
        written.set(root, performance.now());
      });
      watcher.unref();
      watchers.push(watcher);
    } catch {
      // A folder that is not there (yet) has nothing to follow; its version is read instead
    }
  }

  return {
    lastWrite: (root: string) => written.get(root) ?? 0,
    close() {
      for (const watcher of watchers) {
        watcher.close();
      }
    }
  };
}

function versionsOf(roots: readonly string[]) {
  return roots.map(root => manifestAt(root)?.version ?? "").join("\n");
}

/** Whether the package in `root` has all of its files, as far as its build manifest or a quiet while tells. */
export function isWhole({ root, isQuiet }: {
  root: string;
  isQuiet: boolean;
}) {
  const dist = path.join(root, DIST_FOLDER);
  // A manifest of another version than the package's is that of the files being replaced
  const hasManifest = readBuildManifest(dist)?.version === (manifestAt(root)?.version ?? "");
  return hasManifest ? incompleteFolder(dist) === undefined : isQuiet;
}

/**
 * Resolves once every package of `roots` is whole and its version reads the
 * same twice in a row.
 *
 * @returns Whether it is settled; false when the limit passed, or the signal ended the wait, first.
 */
export async function waitForInstall({
  roots, lastWrite, isExpected = false, isUnderway = () => false, isComplete = () => true, signal, startLimitMilliseconds = START_LIMIT_MILLISECONDS, now = () => performance.now(),
  quietMilliseconds = INSTALL_QUIET_MILLISECONDS,
  pollMilliseconds = POLL_MILLISECONDS,
  limitMilliseconds = INSTALL_LIMIT_MILLISECONDS
}: InstallWait) {
  const started = now();
  let previous = versionsOf(roots);
  for (;;) {
    await sleep(pollMilliseconds);
    const current = versionsOf(roots);
    const isSame = current === previous;
    previous = current;
    // What was written before the wait began is no sign of an install that follows it
    const hasStarted = !isExpected || isUnderway() || roots.some(root => lastWrite(root) > started) || now() - started > startLimitMilliseconds;
    const isSettled = hasStarted && isSame && isComplete() && roots.every(root => isWhole({
      root,
      isQuiet: now() - Math.max(lastWrite(root), started) >= quietMilliseconds
    }));
    if (isSettled) {
      return true;
    }

    const isOver = signal?.aborted === true || now() - started > limitMilliseconds;
    if (isOver) {
      return false;
    }
  }
}
