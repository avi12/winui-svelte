import type { Plugin } from "vite";

// An importer saved before the file it imports exists (an agent moving a file
// rewrites the importers, then writes the file) fails its swap, and the window
// keeps the code it had. Vite retries such an importer when a file is created,
// but it records one only for a browser; a module runner learns only that a
// fetch failed. The importers whose fetches failed, by environment name, swap
// again with the next file that is created.
const failedImporters = new Map<string, Set<string>>();

/** Records that a module `importer` imports could not be fetched in this environment. */
export function noteFailedImport({ environment, importer }: {
  environment: string;
  importer: string;
}) {
  const importers = failedImporters.get(environment) ?? new Set<string>();
  failedImporters.set(environment, importers);
  importers.add(importer);
}

/** The importers waiting for a file to be created, by environment, as plain data that the next server is given (`restoreFailedImports`). */
export function failedImportsSnapshot() {
  return [...failedImporters].map(([environment, importers]) => [environment, [...importers]] satisfies [string, string[]]);
}

/** Takes over what the server before this one was waiting for. */
export function restoreFailedImports(snapshot: ReturnType<typeof failedImportsSnapshot>) {
  for (const [environment, importers] of snapshot) {
    const waiting = failedImporters.get(environment) ?? new Set<string>();
    failedImporters.set(environment, waiting);
    for (const importer of importers) {
      waiting.add(importer);
    }
  }
}

/** The plugin that swaps the importers of a failed fetch again when a file is created. */
export function missingImportsPlugin() {
  const plugin: Plugin = {
    name: "winui:missing-imports",
    hotUpdate({ type, modules }) {
      const importers = failedImporters.get(this.environment.name);
      const isRetry = type === "create" && importers !== undefined && importers.size > 0;
      if (!isRetry) {
        return undefined;
      }

      const waiting = [...importers].flatMap(file => [...this.environment.moduleGraph.getModulesByFile(file) ?? []]);
      importers.clear();
      return [...modules, ...waiting];
    }
  };
  return plugin;
}
