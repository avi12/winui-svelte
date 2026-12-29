import { followWrites, isWhole, waitForInstall } from "./install-settled.ts";
import { hasManifest, modulesFolderOf } from "./package-identity.ts";
import type { ServedPackage } from "./package-registry.ts";
import { lookUpFrom, registry } from "./package-registry.ts";
import { existsSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { z } from "zod";

/**
 * Waits for the install a dependency change started to be whole, as far as
 * this run can tell: the packages it serves are whole, and nothing was
 * written under the folders they live in for a quiet while.
 */
const NODE_MODULES = "node_modules";
/** The files a package manager writes as it finishes, beside the app's manifest. */
export const LOCKFILES = ["bun.lock", "bun.lockb", "pnpm-lock.yaml", "package-lock.json", "yarn.lock"] as const;
// Bun writes the lockfile and the manifest at the end of an `add`, in either order
const SAME_INSTALL_MILLISECONDS = 5000;
const DEPENDENCY_FIELDS = ["dependencies", "devDependencies", "optionalDependencies", "peerDependencies"] as const;

const manifestSchema = z.looseObject({
  dependencies: z.record(z.string(), z.string()).optional(),
  devDependencies: z.record(z.string(), z.string()).optional(),
  optionalDependencies: z.record(z.string(), z.string()).optional(),
  peerDependencies: z.record(z.string(), z.string()).optional()
});

// What the app's manifest declared when it was last looked at, by folder
const declared = new Map<string, string>();

function declaredIn(manifestFolder: string) {
  try {
    const manifest = manifestSchema.parse(JSON.parse(readFileSync(path.join(manifestFolder, "package.json"), "utf8")));
    return JSON.stringify(DEPENDENCY_FIELDS.map(field => manifest[field] ?? {}));
  } catch {
    return "";
  }
}

/** Notes what the app declares now; whether it differs from what it declared before. */
function hasDeclarationChanged(manifestFolder: string) {
  const now = declaredIn(manifestFolder);
  const before = declared.get(manifestFolder) ?? now;
  declared.set(manifestFolder, now);
  return now !== before;
}

// Whether the manifest was written by the package manager itself, at the end of its install, rather than by hand before one
function isInstallWritten(manifestFolder: string) {
  const [manifest = 0, ...locks] = ["package.json", ...LOCKFILES].map(file => statSync(path.join(manifestFolder, file), { throwIfNoEntry: false })?.mtimeMs ?? 0);
  return Math.max(...locks) > manifest - SAME_INSTALL_MILLISECONDS;
}

// Whether each package that is served and declared by the app is in its folder, whole: a package manager removes the
// folder of the version it replaces before it writes the new one
function isDeclaredWhole(manifestFolder: string) {
  const known = declared.get(manifestFolder) ?? "";
  const names = new Set(registry.packages.map(({ name }) => name).filter(name => known.includes(`${JSON.stringify(name)}:`)));
  // By Node's lookup: a workspace has its packages in a folder above
  const isFound = [...names].map(name => lookUpFrom({
    from: path.join(manifestFolder, "package.json"),
    name
  })).every(root => root !== null && isWhole({
    root,
    isQuiet: true
  }));
  return isFound && registry.packages.filter(({ name }) => names.has(name)).every(isPlaced);
}

// A served copy that is gone from its folder (a nested one) is found by an importer of its own, else the install is not over
function isPlaced(served: ServedPackage) {
  const isThere = hasManifest(served.now);
  return isThere || served.importers.some(({ file }) => lookUpFrom({
    from: file,
    name: served.name
  }) !== null);
}

/**
 * Resolves once the install that follows a change of the app's manifest is
 * whole.
 *
 * @returns Whether it is; false when it never was within the limit.
 */
export function settleInstall({ manifestFolder, isUnderway = () => false, signal }: {
  readonly manifestFolder: string;
  /** Whether a file of an installed package was seen written, which may be before the wait begins. */
  readonly isUnderway?: () => boolean;
  /** Ends the wait, as the server closes. */
  readonly signal?: AbortSignal;
}) {
  const roots = [...new Set(registry.packages.flatMap(served => [served.root, served.now]))].filter(root => existsSync(root));
  const watched = [...new Set([path.join(manifestFolder, NODE_MODULES), ...roots.flatMap(root => modulesFolderOf(root) ?? [])])].filter(folder => existsSync(folder));
  const writes = followWrites(watched);
  // The folders that hold the packages count as one more: a package nobody serves yet may be what arrives
  return waitForInstall({
    signal,
    isUnderway,
    roots: [...roots, ...watched],
    isExpected: hasDeclarationChanged(manifestFolder) && !isInstallWritten(manifestFolder),
    // The manifest may lose a dependency meanwhile, as with a `bun remove`
    isComplete() {
      hasDeclarationChanged(manifestFolder);
      return isDeclaredWhole(manifestFolder);
    },
    lastWrite: () => Math.max(0, ...watched.map(writes.lastWrite))
  }).finally(() => writes.close());
}

/** Notes what the app declares as the first look. */
export function noteDeclared(manifestFolder: string) {
  declared.set(manifestFolder, declaredIn(manifestFolder));
}
