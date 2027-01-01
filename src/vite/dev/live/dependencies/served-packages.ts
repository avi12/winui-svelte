import { briefAnswers } from "#src/vite/dev/live/brief-answers.js";
import { bindingsDigest, readBuildManifest } from "./build-manifest.ts";
import { heldFile, isHeldCopy } from "./held-package.ts";
import { handedFile } from "./handed-packages.ts";
import type { HandedPackage } from "./handed-packages.ts";
import { hasManifest, installedRootOf, isInNodeModules, isLinkTo, isSameFolder, lookUp, manifestAt, ownPackageName, requirementsAt } from "./package-identity.ts";
import { forgetFolders, installed, lookUpFrom, ownerOf, packageOfId, readRoot, registry, rootOf } from "./package-registry.ts";
import type { ServedPackage } from "./package-registry.ts";
import { namePackageFolder } from "#src/vite/hot-swap/package-folders.js";
import path from "node:path";

/** All that is known of the served packages, as plain data that another thread can be given. */
export interface ServedPackagesSnapshot {
  readonly apps: readonly string[];
  readonly packages: readonly ServedPackage[];
  readonly handed: readonly HandedPackage[];
}

const BUILT_FOLDER_NAME = "dist";
const PACKAGE_MANIFEST = "package.json";
const EVERY_PACKAGE = "*";

// Pairs of a package and an importer already looked at; looked at again once something moved
const seenImporters = new Set<string>();
// Other folders of the same version that stand for a package until the next install, by their path in lower case
const twins = new Map<string, ServedPackage>();

const relocated = briefAnswers(() => {
  supersessions();
  return true;
});

/** Everything known, to give to a server in another thread (`restore`). */
export function snapshot() {
  const plain: ServedPackagesSnapshot = structuredClone(registry);
  return plain;
}

/** Drops what is remembered of the disk, which an install made out of date. */
export function forgetDisk() {
  forgetFolders();
  twins.clear();
  relocated.forget();
}

/** Takes over what another server knew (`snapshot`), in place of what this one does. */
export function restore(state: ServedPackagesSnapshot) {
  const { apps, packages, handed } = structuredClone(state);
  Object.assign(registry, {
    apps,
    packages,
    handed
  });
  seenImporters.clear();
  forgetDisk();
}

// Where an importer is as known now, without looking for one that is gone: `supersessions` goes round until all are found
function knownPlace(file: string) {
  const served = packageOfId(file);
  if (served === undefined) {
    return file;
  }

  const relative = path.relative(served.root, file);
  return isInNodeModules(relative) ? file : path.join(served.now, relative);
}

function isIn({ served, folder }: {
  served: ServedPackage;
  folder: string;
}) {
  return twins.get(folder.toLowerCase()) === served || isSameFolder({
    folder: served.now,
    other: folder
  });
}

function moveTo({ served, root }: {
  served: ServedPackage;
  root: string;
}) {
  served.now = root;
  seenImporters.clear();
  // Every copy of the hot swap, also one loaded before or after the move, must know both folders
  const isOwn = served.name === ownPackageName();
  if (isOwn) {
    namePackageFolder(path.join(served.root, BUILT_FOLDER_NAME));
    namePackageFolder(path.join(root, BUILT_FOLDER_NAME));
  }
}

// Follows a package to where its importers find it now. While one of them
// still finds it where it was, the new place is a second version beside it.
function follow(served: ServedPackage) {
  const places = served.importers.map(({ file }) => lookUpFrom({
    from: knownPlace(file),
    name: served.name
  })).filter(place => place !== null);
  const isStillThere = places.some(place => isSameFolder({
    folder: place,
    other: served.now
  }));
  const [root] = places;
  const hasStayed = isStillThere || root === undefined;
  if (hasStayed) {
    return false;
  }

  moveTo({
    served,
    root
  });
  return true;
}

/**
 * Looks up every served package again from its importers, and follows those
 * installed elsewhere since. Asked before a restarted server gives its first
 * answer, so that no module is answered from the old place of a package while
 * another is from the new one.
 *
 * @returns the packages that moved: name, first version, and the folder they are in now.
 */
export function supersessions() {
  const moved = new Set<ServedPackage>();
  // An importer may sit in a package that moved too, so once more after each round that moved one
  let roundsLeft = registry.packages.length + 1;
  let followed = registry.packages.filter(follow);
  while (followed.length > 0 && roundsLeft > 0) {
    for (const served of followed) {
      moved.add(served);
    }

    roundsLeft -= 1;
    followed = registry.packages.filter(follow);
  }

  return [...moved].map(({ name, version, now }) => ({
    name,
    version,
    now
  }));
}

/**
 * Whether `id` is of an installed package that is gone from its folder; with
 * `isBrief`, one that was there a moment ago is not asked for again.
 */
export function isGone({ id, isBrief }: {
  id: string;
  isBrief: boolean;
}) {
  // Never told by the file itself: a component's sheet (`X.svelte-winui-css.js`) is in a package's folder by its id only
  const root = path.isAbsolute(id) ? installedRootOf(id) : null;
  if (root === null) {
    return false;
  }

  return isBrief ? installed.answer(root) !== true : !hasManifest(root);
}

/** Where to read `file`, an id as served: itself while its package is in place, else the same file where the package is now. */
export function fileNow(file: string) {
  const served = packageOfId(file);
  if (served === undefined) {
    return file;
  }

  const relative = path.relative(served.root, file);
  if (isInNodeModules(relative)) {
    return file;
  }

  const isMissing = installed.answer(readRoot(served)) !== true;
  if (isMissing) {
    relocated.answer(EVERY_PACKAGE);
  }

  const root = readRoot(served);
  if (isHeldCopy(root)) {
    // A late file of a held package, from the copy of the version that runs, if the copy still has it as it was made
    return heldFile({
      folder: root,
      name: relative
    }) ?? path.join(served.now, relative);
  }

  const isInPlace = isSameFolder({
    folder: root,
    other: served.root
  });
  return isInPlace ? file : path.join(root, relative);
}

// Remembers an importer that finds the package by Node's lookup. One that got
// it another way (`resolve.dedupe`, an alias) would find another package.
function remember({ served, file }: {
  served: ServedPackage;
  file: string;
}) {
  const owner = ownerOf(file);
  const pair = `${served.root}|${owner}`;
  if (seenImporters.has(pair)) {
    return;
  }

  seenImporters.add(pair);
  const place = lookUp({
    from: knownPlace(file),
    name: served.name
  });
  const isFinder = place !== null && isIn({
    served,
    folder: place
  });
  if (!isFinder) {
    return;
  }

  // An importer has one package of a name: the one it was last given
  for (const other of registry.packages.filter(candidate => candidate.name === served.name && candidate !== served)) {
    other.importers = other.importers.filter(importer => importer.owner !== owner);
    seenImporters.delete(`${other.root}|${owner}`);
  }

  const isRemembered = served.importers.some(importer => importer.owner === owner);
  if (!isRemembered) {
    served.importers = [...served.importers, {
      owner,
      file
    }];
  }
}

function choose({ root, importer }: {
  root: string;
  importer: string | undefined;
}) {
  const candidates = registry.packages.filter(served => isIn({
    served,
    folder: root
  }));
  const first = candidates.find(served => isSameFolder({
    folder: served.root,
    other: root
  })) ?? candidates[0];
  const isPlain = candidates.length < 2 || importer === undefined;
  if (isPlain) {
    return first;
  }

  // Two versions that an install made one: each importer keeps the ids it holds
  const own = packageOfId(importer);
  const owner = ownerOf(importer);
  return candidates.find(served => served === own)
    ?? candidates.find(served => served.importers.some(known => known.owner === owner))
    ?? first;
}

// By what the build says it made: the files of a copy are too many to compare
function isSameBuild({ folder, other }: {
  folder: string;
  other: string;
}) {
  const [build, otherBuild] = [folder, other].map(root => readBuildManifest(path.join(root, BUILT_FOLDER_NAME)));
  return build !== undefined && JSON.stringify(build) === JSON.stringify(otherBuild);
}

function isServedFrom(root: string) {
  return registry.packages.some(served => isIn({
    served,
    folder: root
  }) || isSameFolder({
    folder: served.root,
    other: root
  }));
}

// Takes in the package of a folder none was served from: one that its
// importers find here now, the same version gone from where it was, another
// instance of it in a package manager's store, or a new one.
function arrive({ root, importer }: {
  root: string;
  importer: string | undefined;
}) {
  const manifest = manifestAt(root);
  if (manifest === null) {
    return;
  }

  const namesakes = registry.packages.filter(served => served.name === manifest.name);
  // One that moved means an install: every package is looked up again
  if (namesakes.some(follow)) {
    supersessions();
  }

  if (isServedFrom(root)) {
    return;
  }

  const sameVersion = namesakes.filter(served => served.version === manifest.version);
  // Gone from there, or there only as a link to here (a store the package manager links in)
  const gone = sameVersion.find(served => !hasManifest(served.now) || isLinkTo({
    link: served.now,
    folder: root
  }));
  // An importer that held it finds it here, while another (often one an install left behind in the store) finds it there
  const owner = importer === undefined ? undefined : ownerOf(importer);
  const reinstalled = gone ?? sameVersion.find(served => served.importers.some(known => known.owner === owner));
  if (reinstalled !== undefined) {
    twins.set(reinstalled.now.toLowerCase(), reinstalled);
    moveTo({
      served: reinstalled,
      root
    });
    return;
  }

  // A thread runs one copy of this package, which reads on from the folder it was first found in
  const isOwn = manifest.name === ownPackageName();
  const twin = isOwn && sameVersion.find(served => isSameBuild({
    folder: served.now,
    other: root
  }));
  if (twin) {
    twins.set(root.toLowerCase(), twin);
    return;
  }

  registry.packages.push({
    root,
    name: manifest.name,
    version: manifest.version,
    now: root,
    importers: [],
    ...isOwn && {
      requirements: requirementsAt(root),
      bindings: bindingsDigest(path.join(root, BUILT_FOLDER_NAME))
    }
  });
}

/**
 * The id to serve for `file`, a file as resolved now: the same file in the
 * folder its package was first served from. `importer` is the id of the
 * module that names the package; none when the file itself was asked for.
 */
export function servedId({ file, importer }: {
  file: string;
  importer: string | undefined;
}) {
  const root = rootOf(file);
  if (root === null) {
    return file;
  }

  if (!isServedFrom(root)) {
    arrive({
      root,
      importer
    });
  }

  const served = choose({
    root,
    importer
  });
  // None is here now: the folder of no package, or the id of one that was first served from here and moved
  if (served === undefined) {
    return file;
  }

  const isOutside = importer !== undefined && packageOfId(importer) !== served;
  if (isOutside) {
    remember({
      served,
      file: importer
    });
  }

  if (served.importers.length === 0) {
    for (const app of registry.apps) {
      remember({
        served,
        file: path.join(app, PACKAGE_MANIFEST)
      });
    }
  }

  const isInPlace = isSameFolder({
    folder: served.root,
    other: root
  });
  return isInPlace ? file : path.join(served.root, path.relative(root, file));
}

/** The file to name to Node for `file`, an external as resolved now (see `handed-packages.ts`). */
export function externalFile(file: string) {
  return handedFile({
    file,
    handed: registry.handed
  });
}

/**
 * The file Node is to load for `file`, the id of a module the app says Node
 * loads itself: where its package is now once that is another version, else
 * the id, by which Node holds it.
 */
export function nativeFile(file: string) {
  const now = fileNow(file);
  const served = now === file ? undefined : packageOfId(file);
  const isOtherVersion = served !== undefined && manifestAt(served.now)?.version !== served.version;
  return isOtherVersion ? now : file;
}
