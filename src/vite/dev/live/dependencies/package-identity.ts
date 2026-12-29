import { existsSync, readFileSync, realpathSync } from "node:fs";
import path from "node:path";
import { z } from "zod";

/** Which package a file belongs to and where a package is installed, read from the disk as it is now. */
const NODE_MODULES = "node_modules";
const SCOPE_MARK = "@";
const PACKAGE_MANIFEST = "package.json";
const DRIVE_PATH = /^[A-Za-z]:[\\/]/u;

const manifestSchema = z.object({
  name: z.string(),
  version: z.string()
});

const workspacesSchema = z.looseObject({ workspaces: z.unknown().refine(value => value != null) });

/** This package's own folder, from source and from the built code alike. */
export const OWN_PACKAGE_ROOT = path.join(import.meta.dirname, "..", "..", "..", "..", "..");

/** Whether two folders are the same one, whatever case they are written in. */
export function isSameFolder({ folder, other }: {
  folder: string;
  other: string;
}) {
  return folder.length === other.length && folder.toLowerCase() === other.toLowerCase();
}

/** Whether a package's manifest is in this folder. */
export function hasManifest(root: string) {
  return existsSync(path.join(root, PACKAGE_MANIFEST));
}

/** The name and version a folder's manifest gives; null unless it gives both. */
export function manifestAt(root: string) {
  try {
    const parsed = manifestSchema.safeParse(JSON.parse(readFileSync(path.join(root, PACKAGE_MANIFEST), "utf8")));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

const requirementsSchema = z.looseObject({
  dependencies: z.record(z.string(), z.string()).optional(),
  peerDependencies: z.record(z.string(), z.string()).optional()
});
const PROJECTION = "@microsoft/dynwinrt";

/** What a version of this package runs on that a running thread cannot change. */
export interface Requirements {
  readonly projection: string | undefined;
  readonly svelte: string | undefined;
}

/** What the manifest in `root` asks for of the projection and of Svelte; undefined with no manifest there. */
export function requirementsAt(root: string) {
  try {
    const { dependencies, peerDependencies } = requirementsSchema.parse(JSON.parse(readFileSync(path.join(root, PACKAGE_MANIFEST), "utf8")));
    return {
      projection: dependencies?.[PROJECTION],
      svelte: peerDependencies?.["svelte"]
    } satisfies Requirements;
  } catch {
    return undefined;
  }
}

/** Whether `relative`, a path inside a package, is in a package installed under that one. */
export function isInNodeModules(relative: string) {
  return relative.split(path.sep).includes(NODE_MODULES);
}

/**
 * The folder of the installed package `file` belongs to; null outside
 * `node_modules`. Told by the path alone, so also once the package is gone.
 */
export function installedRootOf(file: string) {
  const parts = path.normalize(file).split(path.sep);
  const folderAt = parts.lastIndexOf(NODE_MODULES);
  const first = parts[folderAt + 1];
  const isOutside = folderAt < 0 || first === undefined;
  if (isOutside) {
    return null;
  }

  const isScoped = first.startsWith(SCOPE_MARK) && parts[folderAt + 2] !== undefined;
  const nameLength = isScoped ? 2 : 1;
  return parts.slice(0, folderAt + 1 + nameLength).join(path.sep);
}

function nearestFolder({ from, isWanted }: {
  from: string;
  isWanted: (folder: string) => boolean;
}) {
  let folder = path.normalize(from);
  for (;;) {
    if (isWanted(folder)) {
      return folder;
    }

    const above = path.dirname(folder);
    if (above === folder) {
      return null;
    }

    folder = above;
  }
}

/** The nearest folder at or above `folder` whose manifest names a package and its version. */
export function namedFolderAbove(folder: string) {
  return DRIVE_PATH.test(folder) ? nearestFolder({
    from: folder,
    isWanted: candidate => manifestAt(candidate) !== null
  }) : null;
}

/** The nearest folder at or above `folder` with any manifest. */
export function manifestFolderAbove(folder: string) {
  return DRIVE_PATH.test(folder) ? nearestFolder({
    from: folder,
    isWanted: hasManifest
  }) : null;
}

/** Node's lookup of the package `name` from a file, whatever its version: the nearest one installed above the file now. */
export function lookUp({ from, name, isHolder = () => true }: {
  from: string;
  name: string;
  /** Whether a folder may hold the package in its `node_modules`; the lookup goes on above one that may not. */
  isHolder?: (folder: string) => boolean;
}) {
  const holder = nearestFolder({
    from: path.dirname(from),
    isWanted: folder => hasManifest(path.join(folder, NODE_MODULES, name)) && isHolder(folder)
  });
  return holder === null ? null : realpathSync.native(path.join(holder, NODE_MODULES, name));
}

/** Whether `link` is a link to `folder` now. */
export function isLinkTo({ link, folder }: {
  link: string;
  folder: string;
}) {
  const isItself = isSameFolder({
    folder: link,
    other: folder
  });
  if (isItself) {
    return false;
  }

  try {
    return isSameFolder({
      folder: realpathSync.native(link),
      other: folder
    });
  } catch {
    return false;
  }
}

let ownName: string | undefined;

/** The name this package is published by, read once: an install may remove the folder this code runs from. */
export function ownPackageName() {
  ownName ??= manifestAt(OWN_PACKAGE_ROOT)?.name;
  return ownName;
}

const PROTOCOL_FOLDER = "protocol";

/** Whether `file` is the `protocol` folder's file of this package (not of an app that has one named alike). */
export function isOwnContract(file: string) {
  const protocol = path.dirname(path.resolve(file));
  const root = path.dirname(protocol);
  return path.basename(protocol) === PROTOCOL_FOLDER && manifestAt(root)?.name === ownPackageName();
}

/** The `node_modules` folder an installed package is in; undefined for a package that is not installed. */
export function modulesFolderOf(root: string) {
  const parts = path.normalize(root).split(path.sep);
  const modulesAt = parts.lastIndexOf(NODE_MODULES);
  return modulesAt < 0 ? undefined : parts.slice(0, modulesAt + 1).join(path.sep);
}

/** Whether a folder is the root of a workspace: its manifest lists workspaces, or a pnpm workspace file is beside it. */
export function isWorkspaceRoot(folder: string) {
  if (existsSync(path.join(folder, "pnpm-workspace.yaml"))) {
    return true;
  }

  try {
    return workspacesSchema.safeParse(JSON.parse(readFileSync(path.join(folder, PACKAGE_MANIFEST), "utf8"))).success;
  } catch {
    return false;
  }
}
