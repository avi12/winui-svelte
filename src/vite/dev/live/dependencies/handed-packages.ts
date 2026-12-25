import { hasManifest, installedRootOf, isLinkTo, isSameFolder, manifestAt } from "./package-identity.ts";
import path from "node:path";

/**
 * The packages Node loads itself, by the folder each was first named to it
 * from. Node holds what it loaded by that url, so the same version installed
 * elsewhere keeps it. To Node another version is another package, and it is
 * named by where it is.
 */
export interface HandedPackage {
  readonly root: string;
  readonly name: string;
  readonly version: string;
  /** Folders the same version was installed in since, which stand for `root`. */
  readonly aliases: string[];
}

function isMovedTo({ given, root }: {
  given: HandedPackage;
  root: string;
}) {
  const manifest = manifestAt(root);
  const isSameVersion = given.name === manifest?.name && given.version === manifest.version;
  // Gone from there, or there only as a link to here (a store the package manager links in)
  return isSameVersion && (!hasManifest(given.root) || isLinkTo({
    link: given.root,
    folder: root
  }));
}

/** The file to name to Node for `file`, one it loads itself; a package seen for the first time joins `handed`. */
export function handedFile({ file, handed }: {
  file: string;
  handed: HandedPackage[];
}) {
  const root = installedRootOf(file);
  if (root === null) {
    return file;
  }

  function isHere(folder: string) {
    return isSameFolder({
      folder,
      other: root ?? ""
    });
  }

  if (handed.some(given => isHere(given.root))) {
    return file;
  }

  const known = handed.find(given => given.aliases.some(isHere));
  const moved = known ?? handed.find(given => isMovedTo({
    given,
    root
  }));
  if (moved === undefined) {
    const manifest = manifestAt(root);
    if (manifest !== null) {
      handed.push({
        root,
        name: manifest.name,
        version: manifest.version,
        aliases: []
      });
    }

    return file;
  }

  if (known === undefined) {
    moved.aliases.push(root);
  }

  return path.join(moved.root, path.relative(root, file));
}
