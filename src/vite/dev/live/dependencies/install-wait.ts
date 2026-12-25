import { followWrites, waitForInstall } from "./install-settled.ts";
import { modulesFolderOf } from "./package-identity.ts";
import { registry } from "./package-registry.ts";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { z } from "zod";

/**
 * Waits for the install a dependency change started to be whole, as far as
 * this run can tell: the packages it serves are whole, and nothing was
 * written under the folders they live in for a quiet while.
 */
const NODE_MODULES = "node_modules";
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

/**
 * Resolves once the install that follows a change of the app's manifest is
 * whole.
 *
 * @returns Whether it is; false when it never was within the limit.
 */
export function settleInstall(manifestFolder: string) {
  const roots = [...new Set(registry.packages.flatMap(served => [served.root, served.now]))].filter(root => existsSync(root));
  const watched = [...new Set([path.join(manifestFolder, NODE_MODULES), ...roots.flatMap(root => modulesFolderOf(root) ?? [])])].filter(folder => existsSync(folder));
  const writes = followWrites(watched);
  // The folders that hold the packages count as one more: a package nobody serves yet may be what arrives
  return waitForInstall({
    roots: [...roots, ...watched],
    isExpected: hasDeclarationChanged(manifestFolder),
    lastWrite: () => Math.max(0, ...watched.map(writes.lastWrite))
  }).finally(() => writes.close());
}

/** Notes what the app declares as the first look. */
export function noteDeclared(manifestFolder: string) {
  declared.set(manifestFolder, declaredIn(manifestFolder));
}
