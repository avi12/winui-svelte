import { readFile } from "node:fs/promises";
import path from "node:path";

const LIBRARY_ENTRY = ["node_modules", "winui-svelte", "dist", "components"];
const INDEX_FILE = "index.d.ts";
const COMPONENT_EXPORT = /export \{ default as (\w+) \} from "[^"]+\.svelte";/g;
const RE_EXPORT = /export \* from "(\.[^"]+)";/g;
const MAX_DEPTH = 3;

async function textOf(file: string) {
  return readFile(file, "utf8").catch(() => undefined);
}

// The components of one declaration file, and the files it re-exports with `export *`
async function readDeclarations(file: string) {
  const text = await textOf(file);
  const isMissing = text === undefined;
  if (isMissing) {
    return {
      names: [],
      reExports: []
    };
  }

  return {
    names: Array.from(text.matchAll(COMPONENT_EXPORT), ([, name]) => name ?? ""),
    reExports: Array.from(text.matchAll(RE_EXPORT), ([, specifier]) =>
      path.join(path.dirname(file), `${(specifier ?? "").replace(/\.js$/, "")}.d.ts`)
    )
  };
}

// Every component exported from an entry file, following its `export *` chain level by level
async function namesIn(entry: string) {
  const names: string[] = [];
  let level = [entry];
  for (let depth = 0; depth <= MAX_DEPTH && level.length > 0; depth++) {
    const read = await Promise.all(level.map(readDeclarations));
    names.push(...read.flatMap(each => each.names));
    level = read.flatMap(each => each.reExports);
  }

  return names;
}

/**
 * The components winui-svelte exports from `winui-svelte/components`, read from the copy installed above a file: the
 * library's own export list, so the names are never kept anywhere else. Empty when the library is not installed.
 */
export async function libraryComponentsOf(file: string) {
  for (let folder = path.dirname(file); ; folder = path.dirname(folder)) {
    const entry = path.join(folder, ...LIBRARY_ENTRY, INDEX_FILE);
    const names = await namesIn(entry);
    if (names.length > 0) {
      return [...new Set(names)].sort();
    }

    const isRoot = path.dirname(folder) === folder;
    if (isRoot) {
      return [];
    }
  }
}
