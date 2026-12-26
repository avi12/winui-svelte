import { bindingsDigest } from "./build-manifest.ts";
import { ownPackageName, requirementsAt } from "./package-identity.ts";
import type { Requirements } from "./package-identity.ts";
import { readRoot, registry } from "./package-registry.ts";
import type { ServedPackage } from "./package-registry.ts";
import path from "node:path";

/**
 * Whether another version of this package fits what a running thread cannot
 * change: the projection (`@microsoft/dynwinrt`), whose values every live
 * control holds, and Svelte. One that needs another projection, or does not
 * take the Svelte that runs, is held whole (`swap-policy.ts`): half of an
 * install is worse than none.
 */
const SVELTE = "svelte";
const RANGE = /^(?<first>\d+\.\d+\.\d+) - (?<last>\d+\.\d+\.\d+)$/u;

function compareVersions({ version, other }: {
  version: string;
  other: string;
}) {
  const [parts, others] = [version, other].map(text => text.split(".").map(part => Number.parseInt(part, 10)));
  for (const [iPart, part] of (parts ?? []).entries()) {
    const difference = part - (others?.[iPart] ?? 0);
    if (difference !== 0) {
      return difference;
    }
  }

  return 0;
}

// This package names the first and the last Svelte it takes; a range written another way is left to the package manager
function isInRange({ version, range }: {
  version: string;
  range: string;
}) {
  const { first, last } = RANGE.exec(range)?.groups ?? {};
  if (first === undefined || last === undefined) {
    return true;
  }

  return compareVersions({
    version,
    other: first
  }) >= 0 && compareVersions({
    version,
    other: last
  }) <= 0;
}

/** Whether a version with the requirements `next` runs on what the one with `running` runs on, beside the Svelte that runs. */
export function isFitting({ running, next, svelte }: {
  running: Requirements;
  next: Requirements;
  svelte: string | undefined;
}) {
  const isSameProjection = running.projection === next.projection;
  const isSvelteTaken = svelte === undefined || next.svelte === undefined || isInRange({
    version: svelte,
    range: next.svelte
  });
  return isSameProjection && isSvelteTaken;
}

function isUnfit(served: ServedPackage) {
  const next = requirementsAt(served.now);
  const isKnown = served.name === ownPackageName() && served.requirements !== undefined && next !== undefined;
  if (!isKnown || served.requirements === undefined) {
    return false;
  }

  return !isFitting({
    running: served.requirements,
    next,
    svelte: registry.packages.find(({ name }) => name === SVELTE)?.version
  });
}

/** Holds this package while the version installed now does not fit the running threads, and lets it go once one does. */
export function holdUnfit() {
  for (const served of registry.packages) {
    served.isUnfit = isUnfit(served);
  }
}

/** What to say when the bindings of the version installed now are others than those the threads began with; undefined when they are not, or nothing tells. */
export function changedBindingsLine() {
  const served = registry.packages.find(({ name }) => name === ownPackageName());
  const before = served?.bindings;
  const now = served === undefined ? undefined : bindingsDigest(path.join(readRoot(served), "dist"));
  const isChanged = before !== undefined && now !== undefined && now !== before;
  return isChanged ? `the WinUI bindings of ${ownPackageName()} changed: a class that is loaded keeps the members it has until the app's next start, and one that is not comes from the new version` : undefined;
}
