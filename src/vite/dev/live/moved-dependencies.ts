import { existsSync, readFileSync, realpathSync } from "node:fs";
import path from "node:path";
import type { Plugin } from "vite";
import { z } from "zod";
import { briefAnswers } from "./brief-answers.ts";

/**
 * Dependencies installed again while the dev server runs (`bun install`
 * after `pnpm install`, a store pruned, a package manager switched): the
 * files move, but the window still holds the modules it loaded by their
 * first ids, and Node holds the externals it loaded by their first urls. A
 * dependency is never swapped (`recovery.ts`), so a second id for one of its
 * files would be a second copy with state of its own. The server keeps
 * answering by the first ids, reading each file from where it is now.
 *
 * A package is known by its name and version: the same version installed
 * again is the same package, while a new version is a new package and takes
 * the ids of where it is.
 */
const NODE_MODULES = "node_modules";
const SCOPE_MARK = "@";
const PACKAGE_MANIFEST = "package.json";
const queryOrHash = /[?#].*$/u;

const manifestSchema = z.object({
  name: z.string(),
  version: z.string()
});

/** A package as first served: where it was, and how to find it again. */
interface ServedPackage {
  readonly root: string;
  readonly name: string;
  readonly version: string;
  /** The file outside the package that first imported it, which finds it again by Node's lookup. */
  readonly anchor: string | undefined;
}

// Module wide, so a server restarted in place (a changed config) still knows
// what the window holds.
const servedRoots = new Map<string, ServedPackage>();
const firstRootOf = new Map<string, ServedPackage>();
// A package's place now, by its key, when it is the same package as one first served elsewhere.
const movedTo = new Map<string, ServedPackage>();

function hasManifest(root: string) {
  return existsSync(path.join(root, PACKAGE_MANIFEST));
}

const installed = briefAnswers(root => hasManifest(root) || undefined);

// Whether a package is in this folder, or was a moment ago
function isInstalledAt(root: string) {
  return installed.answer(root) === true;
}

function keyOf(file: string) {
  return path.normalize(file).toLowerCase();
}

function identityOf({ name, version }: {
  name: string;
  version: string;
}) {
  return `${name}@${version}`;
}

/** The folder and name of the installed package `file` belongs to; null outside `node_modules`. */
function packageOf(file: string) {
  const parts = path.normalize(file).split(path.sep);
  const folderAt = parts.lastIndexOf(NODE_MODULES);
  const first = parts[folderAt + 1];
  const isOutside = folderAt < 0 || first === undefined;
  if (isOutside) {
    return null;
  }

  const isScoped = first.startsWith(SCOPE_MARK);
  const second = parts[folderAt + 2];
  const nameParts = isScoped && second !== undefined ? [first, second] : [first];
  return {
    root: parts.slice(0, folderAt + 1 + nameParts.length).join(path.sep),
    name: nameParts.join("/")
  };
}

function versionAt(root: string) {
  try {
    const parsed = manifestSchema.safeParse(JSON.parse(readFileSync(path.join(root, PACKAGE_MANIFEST), "utf8")));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

function isInside({ file, folder }: {
  file: string;
  folder: string;
}) {
  const relative = path.relative(folder, file);
  return relative !== "" && !relative.startsWith("..") && !path.isAbsolute(relative);
}

function isLinkTo({ link, folder }: {
  link: string;
  folder: string;
}) {
  try {
    return keyOf(realpathSync.native(link)) === keyOf(folder);
  } catch {
    return false;
  }
}

// Node's lookup from a file: the nearest `node_modules/<name>` above it, as installed now.
function lookUp({ from, served }: {
  from: string;
  served: ServedPackage;
}) {
  let folder = path.dirname(from);
  for (;;) {
    const candidate = path.join(folder, NODE_MODULES, served.name);
    const root = hasManifest(candidate) ? realpathSync.native(candidate) : null;
    const isSamePackage = root !== null && versionAt(root)?.version === served.version;
    if (isSamePackage) {
      return root;
    }

    const above = path.dirname(folder);
    if (above === folder) {
      return null;
    }

    folder = above;
  }
}

// Where a served package is now: where it was, or where its anchor finds it.
function rootNow(served: ServedPackage) {
  if (hasManifest(served.root)) {
    return served.root;
  }

  if (served.anchor === undefined) {
    return null;
  }

  // Typed, since the anchor may sit in a package that moved too, which this asks again.
  const from: string = fileNow(served.anchor);
  return lookUp({
    from,
    served
  });
}

/** Where `file` is now: itself while its package is in place, else the same file of its package where the package is now. */
export function fileNow(file: string) {
  const found = packageOf(file);
  const served = found === null ? undefined : servedRoots.get(keyOf(found.root));
  const isInPlace = served === undefined || isInstalledAt(served.root);
  if (isInPlace) {
    return file;
  }

  const root = rootNow(served);
  return root === null ? file : path.join(root, path.relative(served.root, file));
}

/**
 * The id to serve for `file`, a file as resolved now: the file its package
 * was first served from when that package moved since, else `file`, which
 * is remembered as its package's first place.
 */
export function servedFile({ file, importer }: {
  file: string;
  importer: string | undefined;
}) {
  const found = packageOf(file);
  if (found === null) {
    return file;
  }

  const known = servedRoots.get(keyOf(found.root));
  if (known !== undefined) {
    return file;
  }

  const moved = movedTo.get(keyOf(found.root));
  if (moved !== undefined) {
    return path.join(moved.root, path.relative(found.root, file));
  }

  const manifest = versionAt(found.root);
  if (manifest === null) {
    return file;
  }

  const first = firstRootOf.get(identityOf(manifest));
  // Gone from there, or there only as a link to here (a store the package manager links in)
  const hasMoved = first !== undefined && (!hasManifest(first.root) || isLinkTo({
    link: first.root,
    folder: found.root
  }));
  if (hasMoved) {
    movedTo.set(keyOf(found.root), first);
    return path.join(first.root, path.relative(found.root, file));
  }

  const isOutside = importer !== undefined && !isInside({
    file: importer,
    folder: found.root
  });
  const served = {
    root: found.root,
    name: manifest.name,
    version: manifest.version,
    anchor: isOutside ? importer : undefined
  } satisfies ServedPackage;

  servedRoots.set(keyOf(found.root), served);

  if (first === undefined) {
    firstRootOf.set(identityOf(manifest), served);
  }

  return file;
}

/** `id` with its file swapped by `swap`, its query kept. */
export function withFile({ id, swap }: {
  id: string;
  swap: (file: string) => string;
}) {
  const file = id.replace(queryOrHash, "");
  const swapped = swap(file);
  return swapped === file ? id : `${swapped.replaceAll("\\", "/")}${id.slice(file.length)}`;
}

const packageCacheSchema = z.object({
  packageCache: z.instanceof(Map)
});

/**
 * Drops what is remembered of installed packages, which a reinstall left
 * pointing at folders that are gone: which were there a moment ago, and
 * Vite's own (where `svelte` is from a folder), not in its public types.
 */
export function forgetInstalledPackages(config: object) {
  installed.forget();
  const parsed = packageCacheSchema.safeParse(config);
  if (parsed.success) {
    parsed.data.packageCache.clear();
  }
}

// Whether `id` is of an installed package that is gone from its folder. Never told by the file itself: a component's
// sheet (`X.svelte-winui-css.js`) is in a package's folder by its id only.
function isGone({ id, isThere }: {
  id: string;
  isThere: (root: string) => boolean;
}) {
  const file = id.replace(queryOrHash, "");
  const found = path.isAbsolute(file) ? packageOf(file) : null;
  return found !== null && !isThere(found.root);
}

/**
 * Resolves from where an importer is now and answers by the ids first
 * served; loads a file first served from a folder since emptied from where
 * it is now.
 */
export function movedDependenciesPlugin() {
  return {
    name: "winui-svelte:moved-dependencies",
    enforce: "pre",
    async resolveId(source, importer, options) {
      const resolve = () => this.resolve(
        source, importer === undefined ? undefined : withFile({
          id: importer,
          swap: fileNow
        }), {
          ...options,
          skipSelf: true
        }
      );
      let resolved = await resolve();
      const isStale = resolved !== null && isGone({
        id: resolved.id,
        isThere: isInstalledAt
      });
      if (resolved === null || isStale) {
        forgetInstalledPackages(this.environment.config);
        resolved = await resolve() ?? resolved;
      }

      if (resolved === null || resolved.external === true) {
        return resolved;
      }

      return {
        ...resolved,
        id: withFile({
          id: resolved.id,
          swap: file => servedFile({
            file,
            importer: importer?.replace(queryOrHash, "")
          })
        })
      };
    },
    load(id) {
      const hasMoved = isGone({
        id,
        isThere: hasManifest
      });
      if (!hasMoved) {
        return null;
      }

      installed.forget();
      const file = id.replace(queryOrHash, "");
      const now = fileNow(file);
      // A component's sheet is read by the plugin that makes it
      const isRead = now !== file && existsSync(now);
      return isRead ? readFileSync(now, "utf8") : null;
    }
  } satisfies Plugin;
}
