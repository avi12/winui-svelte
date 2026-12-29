import { briefAnswers } from "#src/vite/dev/live/brief-answers.js";
import { replacedNatives } from "./handed-packages.ts";
import type { HandedPackage } from "./handed-packages.ts";
import type { HeldPackage } from "./swap-policy.ts";
import { hasManifest, installedRootOf, isSameFolder, isWorkspaceRoot, lookUp, manifestAt, manifestFolderAbove, modulesFolderOf, namedFolderAbove } from "./package-identity.ts";
import type { Requirements } from "./package-identity.ts";
import { heldFolder, isHeldWhole } from "./held-package.ts";
import { isHeldName } from "./swap-policy.ts";
import path from "node:path";

/**
 * The packages whose modules the threads hold. A package is known by its name
 * and by who imports it, never by its folder: the ids it was first served by
 * stand for it for the whole run, and an install only changes the folder
 * those ids are read from. Two versions that are installed side by side, each
 * found by importers of its own, stay two packages.
 */
export interface ServedPackage {
  /** The folder its ids are in, for the whole run. */
  readonly root: string;
  readonly name: string;
  /** The version it was first served in. */
  readonly version: string;
  /** The folder it is installed in now. */
  now: string;
  importers: readonly Importer[];
  /** What the version first served runs on (`own-package-fit.ts`); known for this package only. */
  readonly requirements?: Requirements | undefined;
  /** A digest of the bindings the version first served brought; known for this package only, where its build says so. */
  readonly bindings?: string | undefined;
  /** Whether the version installed now does not fit the running threads, which then go on with the first one. */
  isUnfit?: boolean;
}

/** Who imports a package, and so finds it again by Node's lookup. */
interface Importer {
  /** The folder of the importer's own manifest: one file stands for all of its package. */
  readonly owner: string;
  readonly file: string;
}

/** What is known of the packages, as plain data that another thread can be given (`snapshot`). */
interface PackageRegistry {
  /** The folders of the apps served, whose own files are never those of a package. */
  apps: string[];
  packages: ServedPackage[];
  handed: HandedPackage[];
}

/**
 * Module wide, so a server restarted in place (a changed config) still knows
 * what the threads hold; a server in another thread is given it (`restore`).
 */
export const registry: PackageRegistry = {
  apps: [],
  packages: [],
  handed: []
};

/** Whether a folder holds a package now, or did a moment ago. */
export const installed = briefAnswers(root => hasManifest(root) || undefined);
const namedFolders = briefAnswers(namedFolderAbove);
const manifestFolders = briefAnswers(manifestFolderAbove);
/** Drops what is remembered of the folders on disk. */
export function forgetFolders() {
  installed.forget();
  namedFolders.forget();
  manifestFolders.forget();
  versions.forget();
}

/** Names the app a server serves, whose own files are never those of a package. */
export function nameApp(root: string) {
  const folder = manifestFolderAbove(root) ?? path.normalize(root);
  const isKnown = registry.apps.some(app => isSameFolder({
    folder: app,
    other: folder
  }));
  if (!isKnown) {
    registry.apps.push(folder);
  }
}

// Whether a normalized file is in a folder, without the cost of `path.relative`: asked of every package for every import
function isWithin({ file, folder }: {
  file: string;
  folder: string;
}) {
  const isDeeper = file.length > folder.length && file[folder.length] === path.sep;
  return isDeeper && file.slice(0, folder.length).toLowerCase() === folder.toLowerCase();
}

/** The package folder a file is in now, on disk; null for the app's own files. */
export function rootOf(file: string) {
  const root = installedRootOf(file) ?? namedFolders.answer(path.dirname(path.normalize(file))) ?? null;
  const isApp = root !== null && registry.apps.some(app => isSameFolder({
    folder: app,
    other: root
  }));
  return isApp ? null : root;
}

/** The served package an id is of, told by the id alone: its folder may be gone. */
export function packageOfId(id: string) {
  const root = installedRootOf(id);
  if (root !== null) {
    return registry.packages.find(served => isSameFolder({
      folder: served.root,
      other: root
    }));
  }

  const file = path.normalize(id);
  const [nearest] = registry.packages.filter(served => isWithin({
    file,
    folder: served.root
  })).toSorted((one, other) => other.root.length - one.root.length);
  // An app that sits in a linked checkout (its examples) is not a part of it
  const isOfApp = nearest !== undefined && registry.apps.some(app => app.length > nearest.root.length && isWithin({
    file,
    folder: app
  }));
  return isOfApp ? undefined : nearest;
}

const versions = briefAnswers(root => manifestAt(root)?.version);

/** The packages an install replaced that the threads go on with as they were: held ones, those with a native addon, and this one while it does not fit them. */
export function heldPackages() {
  const served = registry.packages.filter(({ name, isUnfit }) => isHeldName(name) || isUnfit === true).map(({ name, version, now }) => ({
    name,
    running: version,
    installed: manifestAt(now)?.version ?? version
  }));
  return [...served.filter(({ running, installed: now }) => running !== now), ...replacedNatives(registry.handed)] satisfies HeldPackage[];
}

/** Where packages are read from now, for those installed elsewhere since: each folder a thread knows, and the one of now. */
export function movedPackages() {
  return registry.packages.map(served => ({
    from: served.root,
    to: readRoot(served)
  })).filter(({ from, to }) => !isSameFolder({
    folder: from,
    other: to
  }));
}

// Where a held package's files are read once an install replaced it: a whole copy of the version it was served in
function replacedCopy(served: ServedPackage) {
  const modulesFolder = modulesFolderOf(served.root);
  const isReplaced = isHeldName(served.name) && versions.answer(served.now) !== served.version;
  if (!isReplaced || modulesFolder === undefined) {
    return undefined;
  }

  const folder = heldFolder({
    modulesFolder,
    name: served.name,
    version: served.version
  });
  return isHeldWhole(folder) ? folder : undefined;
}

function isHeld(served: ServedPackage) {
  const isPinned = isHeldName(served.name) || served.isUnfit === true;
  return isPinned && versions.answer(served.root) === served.version;
}

/** The folder a package's files are read from. */
export function readRoot(served: ServedPackage) {
  const copy = replacedCopy(served);
  if (copy !== undefined) {
    return copy;
  }

  const isInPlace = isSameFolder({
    folder: served.root,
    other: served.now
  });
  const isFirst = isInPlace || isHeld(served);
  return isFirst ? served.root : served.now;
}

/** The folder of the manifest a file is under: one importer of a package stands for all of that folder. */
export function ownerOf(file: string) {
  return manifestFolders.answer(path.dirname(path.normalize(file))) ?? "";
}

/**
 * Node's lookup of a package from a file, as the file's app finds it: a
 * `node_modules` above the app counts only where the app is in a workspace
 * there, so a folder that happens to be above it (the home folder's) is never
 * taken as where an install put the package.
 */
export function lookUpFrom({ from, name }: {
  from: string;
  name: string;
}) {
  const file = path.normalize(from);
  const app = registry.apps.find(folder => isWithin({
    file,
    folder
  }));
  return lookUp({
    from,
    name,
    isHolder(holder) {
      const isInApp = app === undefined || isSameFolder({
        folder: holder,
        other: app
      }) || isWithin({
        file: holder,
        folder: app
      });
      return isInApp || isWorkspaceRoot(holder);
    }
  });
}
