import { incompleteFile, readBuildManifest } from "./build-manifest.ts";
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
  readonly startLimitMilliseconds?: number;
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

function isWhole({ root, isQuiet }: {
  root: string;
  isQuiet: boolean;
}) {
  const dist = path.join(root, DIST_FOLDER);
  const hasManifest = readBuildManifest(dist) !== undefined;
  return hasManifest ? incompleteFile(dist) === undefined : isQuiet;
}

/**
 * Resolves once every package of `roots` is whole and its version reads the
 * same twice in a row.
 *
 * @returns Whether it is settled; false when the limit passed first.
 */
export async function waitForInstall({
  roots, lastWrite, isExpected = false, startLimitMilliseconds = START_LIMIT_MILLISECONDS, now = () => performance.now(),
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
    const hasStarted = !isExpected || roots.some(root => lastWrite(root) > started) || now() - started > startLimitMilliseconds;
    const isSettled = hasStarted && isSame && roots.every(root => isWhole({
      root,
      isQuiet: now() - Math.max(lastWrite(root), started) >= quietMilliseconds
    }));
    if (isSettled) {
      return true;
    }

    const isLate = now() - started > limitMilliseconds;
    if (isLate) {
      return false;
    }
  }
}
