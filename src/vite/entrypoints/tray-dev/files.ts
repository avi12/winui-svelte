import type { TrayBuildFiles } from "#src/vite/entrypoints/tray/build-files.js";
import path from "node:path";
import { normalizePath } from "vite";

const INDEX = "index";

function keyOf(file: string) {
  return normalizePath(path.resolve(file));
}

// What an import and the file it finds share: `./menu`, `@/menu.js` and
// `./menu/index.ts` are all `menu`
function importedName(file: string) {
  const { dir, name } = path.parse(normalizePath(file));
  return name === INDEX ? path.basename(dir) : name;
}

/**
 * The files the tray is made of: the places its entrypoint may be at, then
 * what the last good build read, wherever it sits. A failed build adds to them
 * what it read, and the names of the imports it did not find, so that the save
 * that repairs it counts too.
 *
 * @param candidates - Every path the tray entrypoint may be declared at.
 * @returns `has` for a changed file and `update` for what a build read.
 */
export function trayFiles(candidates: readonly string[]) {
  const entrypoints = new Set(candidates.map(keyOf));
  let files = new Set<string>();
  let missing = new Set<string>();
  return {
    has(file: string) {
      const key = keyOf(file);
      return entrypoints.has(key) || files.has(key) || missing.has(importedName(key));
    },
    update(read: TrayBuildFiles) {
      const keys = read.files.map(keyOf);
      files = new Set(read.isBuilt ? keys : [...files, ...keys]);
      missing = new Set(read.isBuilt ? [] : read.missing.map(importedName));
    }
  };
}
