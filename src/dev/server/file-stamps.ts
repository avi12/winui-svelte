import { readdirSync, statSync } from "node:fs";
import path from "node:path";

const CONFIG_FILE_PATTERN = /^winui\.config\.[cm]?[jt]s$/u;

/** What a file held when a server generation last knew it: when it was written, and its size. */
export type FileStamps = Readonly<Record<string, string>>;

/** The minimum of a file watcher that `catchUp` needs. */
interface Watcher {
  readonly emit: (event: string, ...details: string[]) => unknown;
  readonly once: (event: "ready", listener: () => void) => unknown;
}

function stampOf(file: string) {
  const stats = statSync(file, { throwIfNoEntry: false });
  return stats === undefined ? undefined : `${stats.mtimeMs} ${stats.size}`;
}

/**
 * The stamps of the files a replacing server generation must not lose a write
 * to: the app's config file and every file in the module graphs.
 *
 * @param root - The app's folder.
 * @param files - The files the server loaded.
 * @returns The stamp of each file that exists.
 */
export function takeStamps({ root, files }: {
  readonly root: string;
  readonly files: Iterable<string>;
}) {
  const configFiles = readdirSync(root).filter(name => CONFIG_FILE_PATTERN.test(name)).map(name => path.join(root, name));
  const stamps: Record<string, string> = {};
  for (const file of [...configFiles, ...files]) {
    const stamp = stampOf(file);
    if (stamp !== undefined) {
      stamps[path.resolve(file)] = stamp;
    }
  }

  return stamps;
}

/**
 * Tells the watcher's listeners of each file written, or removed, since
 * `stamps` was taken. A new watcher is still scanning the app's folder for a
 * long while after it exists (tens of seconds with 40,000 files), and says
 * nothing of a write that happens meanwhile; so this looks once at once and
 * again when the watcher is ready, by comparing, not by waiting only.
 *
 * @param watcher - The new server's watcher.
 * @param stamps - What the replaced server's files held.
 * @returns Nothing; the files are looked at now and when the watcher is ready.
 */
export function catchUp({ watcher, stamps }: {
  readonly watcher: Watcher;
  readonly stamps: FileStamps;
}) {
  const pending = new Map(Object.entries(stamps));
  function compare() {
    for (const [file, before] of pending) {
      const now = stampOf(file);
      if (now === before) {
        continue;
      }

      pending.delete(file);
      const event = now === undefined ? "unlink" : "change";
      watcher.emit(event, file);
      // chokidar says `all` itself, after the event; a listener of `all` is told the same way
      watcher.emit("all", event, file);
    }
  }

  compare();
  watcher.once("ready", compare);
}
