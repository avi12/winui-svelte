import { existsSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { z } from "zod";

/**
 * What a build of the package says it made (`scripts/pack/build.ts` writes it
 * last): the size of each file of `dist/`, so that a copy that is still being
 * extracted by a package manager is known to be incomplete.
 */
export const BUILD_MANIFEST_FILE = "build-manifest.json";

const manifestSchema = z.object({
  version: z.string(),
  /** A digest of what `dist/bindings` holds. */
  bindings: z.string(),
  dynwinrt: z.string().optional(),
  /** The size of each file of `dist/` but this one, by its path inside it. */
  files: z.record(z.string(), z.number())
});

/** What the build manifest holds. */
export type BuildManifest = z.infer<typeof manifestSchema>;

// The parsed manifest of each folder, while the file is as it was read: the list is tens of thousands of entries
const read = new Map<string, {
  readonly key: string;
  readonly manifest: BuildManifest | undefined;
}>();

/** Whether the build in `distFolder` wrote a manifest. */
export function hasBuildManifest(distFolder: string) {
  return existsSync(path.join(distFolder, BUILD_MANIFEST_FILE));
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

/**
 * The first file of a build that is missing or not at its size, which stays
 * undefined once a copy is whole. A copy with no manifest has nothing to be
 * checked by.
 */
export function incompleteFile(distFolder: string) {
  const manifest = readBuildManifest(distFolder);
  if (manifest === undefined) {
    return undefined;
  }

  return Object.entries(manifest.files).find(([name, size]) => statSync(path.join(distFolder, name), { throwIfNoEntry: false })?.size !== size)?.[0];
}
