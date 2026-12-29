import { restore as restoreServed, snapshot as servedSnapshot } from "#src/vite/dev/live/dependencies/served-packages.js";
import type { ServedPackagesSnapshot } from "#src/vite/dev/live/dependencies/served-packages.js";
import { readRoot, registry } from "#src/vite/dev/live/dependencies/package-registry.js";
import type { externalVersions, ExternalVersionsSnapshot } from "#src/vite/dev/live/external-versions.js";
import { failedImportsSnapshot, restoreFailedImports } from "#src/vite/dev/swap/missing-imports.js";
import { capturedRoots, HELD_ROOT_NAMES } from "./held-roots.ts";
import { namePackageFolder, packageFolders } from "#src/vite/hot-swap/package-folders.js";
import { existsSync } from "node:fs";
import type { FileStamps } from "./file-stamps.ts";

/**
 * What a server generation hands the next one, as plain data: the urls it
 * first served (so a Node-loaded dependency that changed keeps its version),
 * the packages it serves and where, the importers waiting for a file, and the
 * folders svelte, vite and esm-env are loaded from, which the next generation
 * loads them from too: the threads run that version, and a compiler of
 * another one would make code their runtime cannot take, and the folders of
 * the package's own code the threads run, which are not the next generation's
 * when an install put the package elsewhere (it would take that code for the
 * app's and rewrite the hot swap runtime itself).
 */
export interface ServerSnapshot {
  readonly externals: ExternalVersionsSnapshot;
  readonly served: ServedPackagesSnapshot;
  readonly failedImports: ReturnType<typeof failedImportsSnapshot>;
  readonly heldRoots: Readonly<Record<string, string>>;
  readonly packageFolders: readonly string[];
  /** What the files the server loaded held, for the next server to tell of a write its own watcher is too late for. */
  readonly stamps: FileStamps;
}

// The folder a held package is read from now: where the threads got it (a replaced one from its copy), else where this generation loaded it
function heldRootOf(name: string) {
  const served = registry.packages.find(candidate => candidate.name === name);
  const root = served === undefined ? capturedRoots()[name] : readRoot(served);
  return root !== undefined && existsSync(root) ? root : undefined;
}

/** What the next server needs to go on from this one. */
export function serverState({ externals, stamps }: {
  readonly externals: ReturnType<typeof externalVersions>;
  readonly stamps: FileStamps;
}) {
  const heldRoots = Object.fromEntries(
                      HELD_ROOT_NAMES.flatMap(name => {
    const root = heldRootOf(name);
    return root === undefined ? [] : [[name, root]];
  })
                    );
  return {
    externals: externals.snapshot(),
    served: servedSnapshot(),
    failedImports: failedImportsSnapshot(),
    heldRoots,
    packageFolders: packageFolders(),
    stamps
  } satisfies ServerSnapshot;
}

/** Takes over what the server before this one knew. */
export function restoreServerState({ snapshot, externals }: {
  readonly snapshot: ServerSnapshot;
  readonly externals: ReturnType<typeof externalVersions>;
}) {
  restoreServed(snapshot.served);
  externals.restore(snapshot.externals);
  restoreFailedImports(snapshot.failedImports);
  for (const folder of snapshot.packageFolders) {
    namePackageFolder(folder);
  }
}
