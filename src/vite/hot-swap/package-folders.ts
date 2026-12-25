import path from "node:path";

/**
 * Folders of the package's own code whose modules swap while keeping their
 * state (`isPackage` in `transform.ts`): the package's built code once it is
 * installed or linked into an app (its source swaps nothing), and the folders
 * named by this variable, separated as `PATH` is.
 */
export const PACKAGE_FOLDERS_VARIABLE = "WINUI_SVELTE_PACKAGE_CODE";

/** The package's own code (src from source, dist once built), two folders above this file. */
export const PACKAGE_CODE_FOLDER = path.join(import.meta.dirname, "..", "..");
const BUILT_EXTENSION = ".js";

/** The folders of the package's own code (see `PACKAGE_FOLDERS_VARIABLE`). */
export function packageFolders() {
  const named = (process.env[PACKAGE_FOLDERS_VARIABLE] ?? "").split(path.delimiter).filter(folder => folder !== "");
  const isBuilt = path.extname(import.meta.filename) === BUILT_EXTENSION;
  return isBuilt ? [PACKAGE_CODE_FOLDER, ...named] : named;
}

/**
 * Adds a folder of the package's own code: the package was installed elsewhere
 * while the dev server runs. Named by the variable, which every copy of this
 * package in the thread reads, and every thread and process started from now on.
 */
export function namePackageFolder(folder: string) {
  const isNamed = packageFolders().some(known => path.relative(known, folder) === "");
  if (!isNamed) {
    const named = process.env[PACKAGE_FOLDERS_VARIABLE] ?? "";
    process.env[PACKAGE_FOLDERS_VARIABLE] = named === "" ? folder : `${named}${path.delimiter}${folder}`;
  }
}

/** Whether `file` is inside `folder` (not `folder` itself). */
export function isInsideFolder({ file, folder }: {
  file: string;
  folder: string;
}) {
  const relative = path.relative(folder, file);
  return relative !== "" && !relative.startsWith("..") && !path.isAbsolute(relative);
}
