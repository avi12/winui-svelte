import { isBun } from "#src/runtime/runtime-engine.js";
import { existsSync, readFileSync } from "node:fs";
import * as nodeModule from "node:module";
import path from "node:path";
import { pathToFileURL } from "node:url";

/** Evaluates a file a second time in this process, with the files it imports. */
const relativeImport = /(?:\bfrom\s*|\bimport\s*\(?\s*)["'](\.{1,2}\/[^"']+)["']/gu;

/** The entry and every file it reaches by relative imports. */
export function importedFiles(entry: string) {
  const files = new Set([path.resolve(entry)]);
  for (const file of files) {
    for (const [, specifier = ""] of readFileSync(file, "utf8").matchAll(relativeImport)) {
      const imported = path.resolve(path.dirname(file), specifier);
      if (existsSync(imported)) {
        files.add(imported);
      }
    }
  }

  return files;
}

/**
 * Makes the function that imports an entry again with each of `files`
 * evaluated anew. Node caches a module by its URL, and a module's own imports
 * by theirs, so every one of them takes the next version.
 *
 * @param query - The name the version has in their URLs; one per importer.
 */
export function freshImporter(query: string) {
  let version = 0;
  let versioned = new Set<string>();
  nodeModule.registerHooks?.({
    resolve(specifier, context, nextResolve) {
      const resolved = nextResolve(specifier, context);
      return versioned.has(resolved.url) ? {
        ...resolved,
        url: `${resolved.url}?${query}=${version}`
      } : resolved;
    }
  });
  return ({ entry, files }: {
    readonly entry: string;
    readonly files: Iterable<string>;
  }) => {
    version++;
    versioned = new Set([...files].map(file => pathToFileURL(file).href));

    // Bun caches a module by its file, whatever its query
    if (isBun()) {
      const { cache } = nodeModule.createRequire(import.meta.url);
      for (const file of files) {
        delete cache[file];
      }
    }

    const imported: Promise<unknown> = import(/* @vite-ignore */ `${pathToFileURL(entry).href}?${query}=${version}`);
    return imported;
  };
}
