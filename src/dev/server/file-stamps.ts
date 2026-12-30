import { DEPENDENCY_FILES } from "#src/vite/dev/live/dependencies/dependency-files.js";
import { readdirSync, statSync } from "node:fs";
import path from "node:path";

const CONFIG_FILE_PATTERN = /^winui\.config\.[cm]?[jt]s$/u;
const LOOK_MILLISECONDS = 500;
// The watcher of a new server says nothing of a file for a while (it scans a folder of 40,000 files for tens of seconds, and its `ready` cannot be trusted); this is how long the server looks itself
const BLIND_MILLISECONDS = 30_000;
const WATCHED_EVENTS = ["change", "add", "unlink"] as const;
const INSTALLED_FOLDER = "node_modules";
// A write the server was told of, whose update nobody reported done, counts as delivered after this long (a file no update is worked out for)
const DELIVERY_LIMIT_MILLISECONDS = 15_000;

/** What a file held when a server generation last knew it: when it was written, and its size. */
export type FileStamps = Readonly<Record<string, string>>;

/** The minimum of a file watcher that `watch` needs. */
interface Watcher {
  readonly emit: (event: string, ...details: string[]) => unknown;
  readonly on: (event: string, listener: (file: string) => void) => unknown;
  readonly once: (event: "ready", listener: () => void) => unknown;
}

/**
 * When a file was last written, and its size.
 *
 * @param file - The file.
 * @returns The stamp, or undefined once the file is gone.
 */
export function stampOf(file: string) {
  const stats = statSync(file, { throwIfNoEntry: false });
  return stats === undefined ? undefined : `${stats.mtimeMs} ${stats.size}`;
}

/**
 * What one server generation knows of its files' writes: the stamps it
 * inherited, those of the files it loads, and the writes its watcher told it
 * of. The next generation is handed all of it, so a write that nobody told of
 * (the watcher of each generation is blind for a while after it starts) is
 * still found by whichever generation follows, however many replace each
 * other before the watcher has seen the file.
 *
 * A write counts as known to the next generation only once its update was
 * delivered to the runners (`delivered`): a server replaced while it still
 * works out the update would otherwise hand over a stamp that no one acted on.
 *
 * @param inherited - The stamps the generation before this one handed over.
 * @returns `noteLoaded` (a file the server loads), `take` (the hand-over) and `watch` (looks for writes the watcher misses) and `stop`.
 */
export function createStamps({ inherited = {} }: {
  readonly inherited?: FileStamps | undefined;
} = {}) {
  const known = new Map(Object.entries(inherited));
  // What the watcher told of since: seen by this generation, not yet delivered, so not handed over
  const told = new Map<string, string | undefined>();
  const limits = new Map<string, NodeJS.Timeout>();
  const stopper: { stop: () => void } = { stop() {} };

  // A package manager writes the files it installs again with a new time, and the install transaction applies what changed in them; a stamp would tell of every one as a save
  function isInstalled(file: string) {
    return file.split(path.sep).includes(INSTALLED_FOLDER);
  }

  // A write of these asks for the replacement itself, so the stamp seen with it, not the stamp of whenever the hand-over happens, is what the next generation compares with: a write made while it starts would otherwise be taken as part of the file it began with
  function isRestarting(file: string) {
    const name = path.basename(file);
    return CONFIG_FILE_PATTERN.test(name) || DEPENDENCY_FILES.has(name);
  }

  // A stamp already known wins over a new stat: a write nobody told of is then still seen next time
  function learn(file: string) {
    const resolved = path.resolve(file);
    if (known.has(resolved) || isInstalled(resolved)) {
      return;
    }

    const stamp = stampOf(resolved);
    if (stamp !== undefined) {
      known.set(resolved, stamp);
    }
  }

  function commit({ file, stamp }: {
    readonly file: string;
    readonly stamp: string | undefined;
  }) {
    if (stamp === undefined) {
      known.delete(file);
      return;
    }

    known.set(file, stamp);
  }

  function deliver({ file, stamp }: {
    readonly file: string;
    readonly stamp: string | undefined;
  }) {
    commit({
      file,
      stamp
    });

    if (told.has(file) && told.get(file) === stamp) {
      told.delete(file);
      clearTimeout(limits.get(file));
      limits.delete(file);
    }
  }

  function record({ file, stamp }: {
    readonly file: string;
    readonly stamp: string | undefined;
  }) {
    // A write of the config file, or of a file a dependency change is read from, is delivered by the replacement it asks for, which hands over the stamps once it has them
    if (isRestarting(file)) {
      commit({
        file,
        stamp
      });
      return;
    }

    told.set(file, stamp);
    clearTimeout(limits.get(file));
    const limit = setTimeout(() => deliver({
      file,
      stamp
    }), DELIVERY_LIMIT_MILLISECONDS);
    limit.unref();
    limits.set(file, limit);
  }

  return {
    /**
     * Stamps a file as the server loads it, before it reads it, so a write
     * made while the watcher is still blind is seen against this stamp.
     */
    noteLoaded(file: string) {
      learn(file);
    },
    /**
     * The stamps of the files a replacing server generation must not lose a
     * write to: the app's config file, every file in the module graphs and
     * every file this generation inherited or was told of.
     */
    take({ root, files }: {
      readonly root: string;
      readonly files: Iterable<string>;
    }) {
      const configFiles = readdirSync(root).filter(name => CONFIG_FILE_PATTERN.test(name)).map(name => path.join(root, name));
      for (const file of [...configFiles, ...files]) {
        learn(file);
      }

      return Object.fromEntries(known);
    },
    /**
     * Notes that the update of a write was delivered to the runners (or that
     * none was needed): the next generation need not tell of it again.
     *
     * @param file - The file.
     * @param stamp - What it held when its update began (`stampOf`).
     */
    delivered({ file, stamp }: {
      readonly file: string;
      readonly stamp: string | undefined;
    }) {
      const resolved = path.resolve(file);
      if (known.has(resolved) || told.has(resolved)) {
        deliver({
          file: resolved,
          stamp
        });
      }
    },
    /**
     * Tells the watcher's listeners of each known file written, or removed,
     * since it was stamped: now, and every half second until the watcher can
     * be trusted to have seen the app's folder (a time, since `ready` is
     * not a sign of it). Writes the watcher does tell of update the stamps.
     *
     * The looking stops by itself, and never keeps the process alive.
     */
    watch(watcher: Watcher) {
      for (const event of WATCHED_EVENTS) {
        watcher.on(event, file => {
          const resolved = path.resolve(file);
          const isTold = known.has(resolved) || told.has(resolved) || isRestarting(resolved) && !isInstalled(resolved);
          if (isTold) {
            record({
              file: resolved,
              stamp: stampOf(resolved)
            });
          }
        });
      }

      function compare() {
        for (const file of new Set([...known.keys(), ...told.keys()])) {
          const before = told.has(file) ? told.get(file) : known.get(file);
          const now = stampOf(file);
          if (now === before) {
            continue;
          }

          record({
            file,
            stamp: now
          });
          const event = now === undefined ? "unlink" : "change";
          watcher.emit(event, file);
          // chokidar says `all` itself, after the event; a listener of `all` is told the same way
          watcher.emit("all", event, file);
        }
      }

      compare();
      const looks = setInterval(compare, LOOK_MILLISECONDS);
      const end = setTimeout(() => clearInterval(looks), BLIND_MILLISECONDS);
      looks.unref();
      end.unref();
      watcher.once("ready", compare);
      stopper.stop = () => {
        clearInterval(looks);
        clearTimeout(end);
      };
    },
    /** Stops the looking at once, when the server closes. */
    stop() {
      stopper.stop();
    }
  };
}
