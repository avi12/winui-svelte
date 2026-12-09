import { isBun } from "#src/runtime/runtime-engine.js";
import { existsSync, readFileSync, watch } from "node:fs";
import * as nodeModule from "node:module";
import path from "node:path";
import { pathToFileURL } from "node:url";

/**
 * Hot swaps the host's entry: Node's own main module and the files it imports
 * by a relative path run again in this process, and their `startDev` call
 * hands the open window its new options.
 */
const relativeImport = /(?:\bfrom\s*|\bimport\s*\(?\s*)["'](\.{1,2}\/[^"']+)["']/gu;
const VERSION_QUERY = "winui-host";
const SETTLE_MILLISECONDS = 200;

/** The entry and every file it reaches by relative imports. */
export function hostModules(entry: string) {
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

// Runs the entry again with every module of the host loaded anew. The entry is
// not awaited: it ends in `startDev`, which settles when the window closes.
function runner({ entry, report }: {
  entry: string;
  report: (line: string) => void;
}) {
  let version = 0;
  let versioned = new Set<string>();
  nodeModule.registerHooks?.({
    resolve(specifier, context, nextResolve) {
      const resolved = nextResolve(specifier, context);
      const isHostModule = versioned.has(resolved.url);
      return isHostModule ? {
        ...resolved,
        url: `${resolved.url}?${VERSION_QUERY}=${version}`
      } : resolved;
    }
  });
  return (files: ReadonlySet<string>) => {
    version++;
    versioned = new Set([...files].map(file => pathToFileURL(file).href));

    if (isBun()) {
      const { cache } = nodeModule.createRequire(import.meta.url);
      for (const file of files) {
        delete cache[file];
      }
    }

    import(/* @vite-ignore */ `${pathToFileURL(entry).href}?${VERSION_QUERY}=${version}`).catch((error: unknown) => {
      report(`[vite] ${entry}: ${error instanceof Error ? error.message : String(error)}; the host goes on with the code it had\n`);
    });
  };
}

/** Watches the host's own modules and runs the entry again when one is saved. */
export function swapHostEntry({ entry, report }: {
  entry: string | undefined;
  report: (line: string) => void;
}) {
  if (entry === undefined) {
    return () => {};
  }

  const file = path.resolve(entry);
  const run = runner({
    entry: file,
    report
  });
  const folders = new Map<string, ReturnType<typeof watch>>();
  let files = hostModules(file);
  let timer: NodeJS.Timeout | undefined;

  function swap() {
    files = hostModules(file);
    follow();
    report(`[vite] ${file}: running the host's entry again\n`);
    run(files);
  }

  function follow() {
    for (const folder of new Set([...files].map(item => path.dirname(item)))) {
      if (folders.has(folder)) {
        continue;
      }

      folders.set(
        folder, watch(folder, (_event, name) => {
        const isHostModule = name !== null && files.has(path.join(folder, name));
        if (isHostModule) {
          clearTimeout(timer);
          timer = setTimeout(swap, SETTLE_MILLISECONDS);
        }
      })
      );
    }
  }

  follow();
  return () => {
    clearTimeout(timer);
    for (const watcher of folders.values()) {
      watcher.close();
    }
  };
}
