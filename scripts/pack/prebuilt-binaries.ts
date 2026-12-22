import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { z } from "zod";

const BINARY_FILE = /\.(?:node|exe|dll)$/u;
const PLATFORM = /(?:^|[.-])(x64|arm64)(?=[.-])/u;
const manifestSchema = z.object({ files: z.array(z.string()) });

/** A platform whose prebuilt binaries the package lists but the checkout lacks. */
export interface MissingPlatform {
  platform: string;
  files: string[];
}

/**
 * The platforms whose prebuilt binaries (the `.node`, `.exe` and `.dll` files in `files`) are not on disk.
 *
 * @param root - The package's folder.
 * @returns One entry per platform with the files it lacks.
 */
export function missingPrebuilts(root: string) {
  const { files } = manifestSchema.parse(JSON.parse(readFileSync(path.join(root, "package.json"), "utf8")));
  const missing = new Map<string, string[]>();
  for (const file of files.filter(entry => BINARY_FILE.test(entry))) {
    const platform = PLATFORM.exec(file)?.[1];
    const isMissing = platform !== undefined && !existsSync(path.join(root, file));
    if (isMissing) {
      missing.set(platform, [...missing.get(platform) ?? [], file]);
    }
  }

  return [...missing].map(([platform, lacking]) => ({
    platform,
    files: lacking
  }));
}

/**
 * Words for a missing platform: what is lacking and how to get it.
 *
 * @param missing - A platform from `missingPrebuilts`.
 * @returns A warning of one line.
 */
export function warningOf(missing: MissingPlatform) {
  const count = missing.files.length;
  return `warning: ${count} prebuilt binaries for ${missing.platform} are missing (${missing.files.join(", ")}); a package built here would not run on ${missing.platform}: take them from the native CI workflow's artifacts, or build them on that platform (bun run build:barcode:all and its siblings need Rust, which an app never does)`;
}
