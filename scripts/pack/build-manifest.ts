import { BUILD_MANIFEST_FILE, measureFolders } from "#src/vite/dev/live/dependencies/build-manifest.js";
import type { BuildManifest } from "#src/vite/dev/live/dependencies/build-manifest.js";
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { z } from "zod";

// The last file the build writes: what each folder of dist/ holds, so that a dev run
// can tell a copy a package manager has not finished extracting.

const LEFT_OUT = "!dist/";
const packageSchema = z.object({
  version: z.string(),
  files: z.array(z.string())
});

/** Writes `dist/build-manifest.json` for the files `dist/` holds now. */
export function writeBuildManifest({ packageRoot, distFolder }: {
  packageRoot: string;
  distFolder: string;
}) {
  const { version, files } = packageSchema.parse(JSON.parse(readFileSync(path.join(packageRoot, "package.json"), "utf8")));
  // What package.json's `files` takes out of dist/ again, which an installed copy never has
  const unpublished = files.filter(pattern => pattern.startsWith(LEFT_OUT)).map(pattern => pattern.slice(LEFT_OUT.length));
  const manifest = {
    version,
    unpublished,
    folders: measureFolders({
      distFolder,
      unpublished
    })
  } satisfies BuildManifest;
  writeFileSync(path.join(distFolder, BUILD_MANIFEST_FILE), `${JSON.stringify(manifest)}\n`);
}
