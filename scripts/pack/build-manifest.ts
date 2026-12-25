import { BUILD_MANIFEST_FILE } from "#src/vite/dev/live/dependencies/build-manifest.js";
import type { BuildManifest } from "#src/vite/dev/live/dependencies/build-manifest.js";
import { filesIn } from "#scripts/files-in.ts";
import { createHash } from "node:crypto";
import { readFileSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";

// The last file the build writes: what dist/ holds, by size, so that a dev run
// can tell a copy a package manager has not finished extracting.

const BINDINGS_FOLDER = "bindings";
const DYNWINRT_MANIFEST = path.join("node_modules", "@microsoft", "dynwinrt", "package.json");

function relativeFiles(folder: string) {
  return filesIn(folder).map(file => path.relative(folder, file).replaceAll("\\", "/"));
}

function bindingsDigest(distFolder: string) {
  const hash = createHash("sha256");
  const bindings = path.join(distFolder, BINDINGS_FOLDER);
  for (const name of relativeFiles(bindings).toSorted()) {
    hash.update(`${name} ${statSync(path.join(bindings, name)).size}\n`);
  }

  return hash.digest("hex");
}

function dynwinrtVersion(packageRoot: string) {
  try {
    const parsed: unknown = JSON.parse(readFileSync(path.join(packageRoot, DYNWINRT_MANIFEST), "utf8"));
    return typeof parsed === "object" && parsed !== null && "version" in parsed && typeof parsed.version === "string" ? parsed.version : undefined;
  } catch {
    return undefined;
  }
}

/** Writes `dist/build-manifest.json` for the files `dist/` holds now. */
export function writeBuildManifest({ packageRoot, distFolder }: {
  packageRoot: string;
  distFolder: string;
}) {
  const packaged: unknown = JSON.parse(readFileSync(path.join(packageRoot, "package.json"), "utf8"));
  const version = typeof packaged === "object" && packaged !== null && "version" in packaged ? String(packaged.version) : "";
  const dynwinrt = dynwinrtVersion(packageRoot);
  const files: Record<string, number> = {};
  for (const name of relativeFiles(distFolder).filter(candidate => candidate !== BUILD_MANIFEST_FILE).toSorted()) {
    files[name] = statSync(path.join(distFolder, name)).size;
  }

  const manifest = {
    version,
    bindings: bindingsDigest(distFolder),
    ...dynwinrt !== undefined && {
      dynwinrt
    },
    files
  } satisfies BuildManifest;
  writeFileSync(path.join(distFolder, BUILD_MANIFEST_FILE), `${JSON.stringify(manifest)}\n`);
}
