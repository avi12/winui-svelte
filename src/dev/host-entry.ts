import { freshImporter, importedFiles } from "#src/vite/dev/compiler/fresh-import.js";
import { watch } from "node:fs";
import path from "node:path";

/**
 * Hot swaps the host's entry: Node's own main module and the files it imports
 * by a relative path run again in this process, and their `startDev` call
 * hands the open window its new options.
 */
const VERSION_QUERY = "winui-host";
const SETTLE_MILLISECONDS = 200;

// Runs the entry again with every module of the host loaded anew. The entry is
// not awaited: it ends in `startDev`, which settles when the window closes.
function runner({ entry, report }: {
  entry: string;
  report: (line: string) => void;
}) {
  const importAnew = freshImporter(VERSION_QUERY);
  return (files: ReadonlySet<string>) => {
    importAnew({
      entry,
      files
    }).catch((error: unknown) => {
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
  let files = importedFiles(file);
  let timer: NodeJS.Timeout | undefined;

  function swap() {
    files = importedFiles(file);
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
