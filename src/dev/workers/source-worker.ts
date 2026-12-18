import fileSystem from "node:fs";
import { registerHooks } from "node:module";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { DEV_PRELOAD_ENV } from "./preload.ts";
import { DEV_RESTART_EXIT_CODE } from "./restart.ts";
import { z } from "zod";

// The bootstrap of a dev worker thread or child process: it runs the entry
// named by its first argument from source (Node strips the types), records
// every source file the entry loads, and ends cleanly (DEV_RESTART_EXIT_CODE)
// when one of them changes, so the owner starts it again on the new code at
// its next use. A thread's modules are read once, which is why it ends.

const NODE_MODULES = `${path.sep}node_modules${path.sep}`;
const entry = process.argv[2];
if (entry === undefined) {
  throw new Error("source-worker needs the entry to run");
}

// The entry sees itself as the script: argv is [executable, entry, ...its own arguments]
process.argv.splice(1, 1);

const loaded = new Set<string>();
const watchedDirectories = new Set<string>();

function watchModule(file: string) {
  loaded.add(file);
  const directory = path.dirname(file);
  if (watchedDirectories.has(directory)) {
    return;
  }

  watchedDirectories.add(directory);
  const watcher = fileSystem.watch(directory, (_, fileName) => {
    const isLoadedModule = fileName !== null && loaded.has(path.join(directory, fileName));
    if (isLoadedModule) {
      process.exit(DEV_RESTART_EXIT_CODE);
    }
  });
  // The thread ends when its work does, never kept up by a watcher
  watcher.unref();
}

registerHooks({
  load(url, context, nextLoad) {
    const file = url.startsWith("file:") ? fileURLToPath(url) : undefined;
    const isSource = file !== undefined && !file.includes(NODE_MODULES);
    if (isSource) {
      watchModule(file);
    }

    return nextLoad(url, context);
  }
});

const preloadSchema = z.array(z.string());
const preloads = preloadSchema.parse(JSON.parse(process.env[DEV_PRELOAD_ENV] ?? "[]"));
for (const specifier of preloads) {
  await import(specifier);
}

await import(pathToFileURL(entry).href);
