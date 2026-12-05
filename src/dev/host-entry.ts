import path from "node:path";

/** What the report of a host's own edits needs; the dev server's watcher in use. */
export interface HostEntryWatch {
  /** The file Node started: the host's entry. */
  readonly entry: string | undefined;
  readonly watcher: {
    add(file: string): unknown;
    on(event: "change", listener: (file: string) => void): unknown;
  };
  readonly report: (line: string) => void;
}

/**
 * Reports a saved edit of the host's entry as pending: it is Node's own main
 * module, which opened the window and holds the app's link, so nothing can run
 * it again without opening a second window.
 */
export function reportHostEntryEdits({ entry, watcher, report }: HostEntryWatch) {
  if (entry === undefined) {
    return;
  }

  const file = path.resolve(entry);
  watcher.add(file);
  watcher.on("change", changed => {
    const isEntry = path.relative(file, path.resolve(changed)) === "";
    if (isEntry) {
      report(`[vite] ${file}: pending until you start this process again; the host's entry runs outside the dev server\n`);
    }
  });
}
