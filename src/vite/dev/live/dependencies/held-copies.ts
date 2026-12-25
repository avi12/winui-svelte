import { heldFolder, holdPackage } from "./held-package.ts";
import { installedRootOf, manifestAt, modulesFolderOf } from "./package-identity.ts";
import { registry } from "./package-registry.ts";
import { isHeldName } from "./swap-policy.ts";
import { realpathSync } from "node:fs";

/**
 * Makes the copies of the held packages (`held-package.ts`) in the
 * background, a while after the run has started, so that the first window
 * never waits for them; the packages the first window did not load yet are
 * asked for again later.
 */
const FIRST_MILLISECONDS = 3000;
const LATER_MILLISECONDS = 30_000;

async function holdRunning() {
  for (const served of registry.packages.filter(candidate => isHeldName(candidate.name))) {
    const modulesFolder = modulesFolderOf(served.root);
    const isReplaced = manifestAt(served.root)?.version !== served.version;
    if (isReplaced || modulesFolder === undefined) {
      continue;
    }

    // A link into a package store is read from where it leads
    const source = realpathSync.native(served.root);
    await holdPackage({
      source,
      target: heldFolder({
        modulesFolder,
        name: served.name,
        version: served.version
      }),
      isLinked: installedRootOf(source) === null
    }).catch(() => false);
  }
}

/** Starts making the copies after a while; the returned function stops the waiting. */
export function scheduleHeldCopies() {
  const timers = [FIRST_MILLISECONDS, LATER_MILLISECONDS].map(delay => setTimeout(() => {
    holdRunning().catch(() => undefined);
  }, delay).unref());
  return () => {
    for (const timer of timers) {
      clearTimeout(timer);
    }
  };
}
