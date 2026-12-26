import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { z } from "zod";

/**
 * What a build of the package says it made (`scripts/pack/build.ts` writes it
 * last): how many files each folder of `dist/` holds and a digest of their
 * sizes, so that a copy that is still being extracted by a package manager is
 * known to be incomplete.
 */
export const BUILD_MANIFEST_FILE = "build-manifest.json";

const manifestSchema = z.object({
  version: z.string(),
  /** The files of `dist/` that a build makes and the published package leaves out, which count in no folder: globs from inside `dist/`. */
  unpublished: z.array(z.string()),
  /** What each folder at the top of `dist/` holds, at any depth, by its name; `.` for the files beside this one. */
  folders: z.record(
             z.string(), z.object({
    count: z.number(),
    /** A digest of the path and the size of each file. */
    sizes: z.string()
  })
           )
});

/** What the build manifest holds. */
export type BuildManifest = z.infer<typeof manifestSchema>;

// The parsed manifest of each folder, while the file is as it was read
const read = new Map<string, {
  readonly key: string;
  readonly manifest: BuildManifest | undefined;
}>();

const TOP = ".";
const DIGEST_LENGTH = 16;

/** Whether the build in `distFolder` wrote a manifest. */
export function hasBuildManifest(distFolder: string) {
  return existsSync(path.join(distFolder, BUILD_MANIFEST_FILE));
}

/** A digest of the bindings a build made, by which two builds of them are told apart; undefined for a build that wrote no manifest. */
export function bindingsDigest(distFolder: string) {
  return readBuildManifest(distFolder)?.folders["bindings"]?.sizes;
}

/** The manifest of the build in `distFolder`; undefined for a build that wrote none (an older one, or a checkout's watch build). */
export function readBuildManifest(distFolder: string) {
  const file = path.join(distFolder, BUILD_MANIFEST_FILE);
  const stats = statSync(file, { throwIfNoEntry: false });
  if (stats === undefined) {
    return undefined;
  }

  const key = `${stats.size} ${stats.mtimeMs}`;
  const known = read.get(file);
  if (known?.key === key) {
    return known.manifest;
  }

  let manifest: BuildManifest | undefined;
  try {
    const parsed = manifestSchema.safeParse(JSON.parse(readFileSync(file, "utf8")));
    manifest = parsed.success ? parsed.data : undefined;
  } catch {
    manifest = undefined;
  }

  read.set(file, {
    key,
    manifest
  });
  return manifest;
}

function entriesOf({ folder, isDeep }: {
  folder: string;
  isDeep: boolean;
}) {
  return existsSync(folder) ? readdirSync(folder, {
    recursive: isDeep,
    withFileTypes: true
  }).filter(entry => entry.isFile()).map(entry => path.join(entry.parentPath, entry.name)) : [];
}

function insideOf({ folder, file }: {
  folder: string;
  file: string;
}) {
  return path.relative(folder, file).replaceAll("\\", "/");
}

function sizesOf({ folder, files }: {
  folder: string;
  files: readonly string[];
}) {
  const hash = createHash("sha256");
  for (const file of files.toSorted()) {
    // One removed since it was listed is a build that is not whole
    hash.update(
      `${insideOf({
      folder,
      file
    })} ${statSync(file, { throwIfNoEntry: false })?.size}\n`
    );
  }

  return hash.digest("hex").slice(0, DIGEST_LENGTH);
}

function filesOf({ distFolder, name, unpublished }: {
  distFolder: string;
  name: string;
  unpublished: readonly string[];
}) {
  const uncounted = [BUILD_MANIFEST_FILE, ...unpublished];
  return entriesOf({
    folder: path.join(distFolder, name),
    isDeep: name !== TOP
  }).filter(file => !uncounted.some(pattern => path.posix.matchesGlob(
                                                 insideOf({
    folder: distFolder,
    file
  }), pattern
                                               )));
}

/** What each folder of `dist/` holds now, as the manifest says it. */
export function measureFolders({ distFolder, unpublished }: {
  distFolder: string;
  unpublished: readonly string[];
}) {
  const names = readdirSync(distFolder, { withFileTypes: true }).filter(entry => entry.isDirectory()).map(entry => entry.name);
  const folders: BuildManifest["folders"] = {};
  for (const name of [TOP, ...names]) {
    const files = filesOf({
      distFolder,
      name,
      unpublished
    });
    folders[name] = {
      count: files.length,
      sizes: sizesOf({
        folder: distFolder,
        files
      })
    };
  }

  return folders;
}

/**
 * The first folder of a build that lacks a file or has one not at its size,
 * which stays undefined once a copy is whole. A copy with no manifest has
 * nothing to be checked by.
 */
export function incompleteFolder(distFolder: string) {
  const manifest = readBuildManifest(distFolder);
  if (manifest === undefined) {
    return undefined;
  }

  return Object.entries(manifest.folders).find(([name, { count, sizes }]) => {
    const files = filesOf({
      distFolder,
      name,
      unpublished: manifest.unpublished
    });
    // The sizes are read only once every file is there
    return files.length !== count || sizesOf({
      folder: distFolder,
      files
    }) !== sizes;
  })?.[0];
}
