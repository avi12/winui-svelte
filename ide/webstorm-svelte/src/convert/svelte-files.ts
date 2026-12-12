import { readdir, stat } from "node:fs/promises";
import path from "node:path";

const SVELTE_EXTENSION = ".svelte";
const SKIPPED_FOLDERS = new Set(["node_modules", "dist", "build", ".svelte-kit", ".git", ".idea", ".verify"]);

function isSvelteFile(file: string) {
  return file.toLowerCase().endsWith(SVELTE_EXTENSION);
}

async function listing(folder: string) {
  const entries = await readdir(folder, { withFileTypes: true });
  return entries.map(entry => ({
    full: path.join(folder, entry.name),
    name: entry.name,
    isFolder: entry.isDirectory()
  }));
}

async function filesUnder(root: string) {
  const files: string[] = [];
  let folders = [root];
  while (folders.length > 0) {
    const entries = (await Promise.all(folders.map(folder => listing(folder)))).flat();
    files.push(...entries.filter(entry => !entry.isFolder).map(entry => entry.full));
    folders = entries.filter(entry => entry.isFolder && !SKIPPED_FOLDERS.has(entry.name)).map(entry => entry.full);
  }

  return files;
}

/** The Svelte files in a selection of files and folders: a folder is searched (but not `node_modules`, builds or the like), sorted by path, each once. */
export async function svelteFilesIn(selectedPaths: readonly string[]) {
  const found = await Promise.all(
    selectedPaths.map(async selected => {
      const info = await stat(selected);
      return info.isDirectory() ? filesUnder(selected) : [selected];
    })
  );
  return [...new Set(found.flat().filter(file => isSvelteFile(file)))].toSorted();
}
