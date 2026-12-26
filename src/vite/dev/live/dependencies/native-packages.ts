import { lookUp } from "./package-identity.ts";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { z } from "zod";

/**
 * Whether a package brings a native addon, in its own folder or in a package
 * for this platform that it names as optional. Node loads an addon once per
 * path and never unloads it, and what it made stays its own, so such a package
 * goes on in the version that was loaded.
 */
const ADDON = ".node";
const NODE_MODULES = "node_modules";

const manifestSchema = z.looseObject({
  optionalDependencies: z.record(z.string(), z.string()).optional()
});

// By folder, as it was when it was first asked about: the version that runs then is the one that counts
const answers = new Map<string, boolean>();

function entriesOf(folder: string) {
  try {
    return readdirSync(folder, { withFileTypes: true });
  } catch {
    return [];
  }
}

// The nearest folders first: an addon is seldom deep
function hasAddon(root: string) {
  const folders = [root];
  for (const folder of folders) {
    const entries = entriesOf(folder);
    if (entries.some(entry => entry.isFile() && entry.name.endsWith(ADDON))) {
      return true;
    }

    folders.push(...entries.filter(entry => entry.isDirectory() && entry.name !== NODE_MODULES).map(entry => path.join(folder, entry.name)));
  }

  return false;
}

function optionalFolders(root: string) {
  const manifest = path.join(root, "package.json");
  try {
    const { optionalDependencies = {} } = manifestSchema.parse(JSON.parse(readFileSync(manifest, "utf8")));
    return Object.keys(optionalDependencies).flatMap(name => lookUp({
      from: manifest,
      name
    }) ?? []);
  } catch {
    return [];
  }
}

/** Whether the package in `root` brought a native addon when it was first asked about. */
export function hasNativeAddon(root: string) {
  const known = answers.get(root);
  if (known !== undefined) {
    return known;
  }

  const isNative = [root, ...optionalFolders(root)].some(hasAddon);
  answers.set(root, isNative);
  return isNative;
}
