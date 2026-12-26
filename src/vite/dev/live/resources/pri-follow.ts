import { ResourceManager } from "#winui/microsoft/windows/application-model/resources/ResourceManager";
import { copyFileSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

// A `.pri` that a ResourceManager has open cannot be written again (makepri
// fails on it), and a manager keeps what it read at the start. So a dev run
// opens a copy of the file, and a saved `.pri` is copied again and opened by a
// new manager; every reader of the file takes the new one.
const SNAPSHOT_PREFIX = "winui-svelte-pri-";
const REGISTRY = Symbol.for("winui-svelte.dev.pri-follow");

// What a reader of a `.pri` file holds: the manager of the file's current copy
interface FollowedPri {
  /** The manager over the latest copy of the file. */
  current(): ResourceManager;
  /** Calls `listener` after the file was opened again; returns what stops that. */
  onReopened(listener: () => void): () => void;
  /** Stops following the file and removes its copy. */
  close(): void;
}

interface Follower {
  readonly file: string;
  reopen(): void;
}

function registryOf() {
  const holder: typeof globalThis & { [REGISTRY]?: Set<Follower> } = globalThis;
  holder[REGISTRY] ??= new Set<Follower>();
  return holder[REGISTRY];
}

function keyOf(file: string) {
  return path.resolve(file).toLowerCase();
}

function removeCopy(folder: string) {
  // A manager that is still open holds its copy; the next start's sweep of the temporary folder takes it
  try {
    rmSync(folder, {
      recursive: true,
      force: true
    });
  } catch {
    return;
  }
}

function openCopy(file: string) {
  const folder = mkdtempSync(path.join(tmpdir(), SNAPSHOT_PREFIX));
  const copy = path.join(folder, path.basename(file));
  copyFileSync(file, copy);
  return {
    folder,
    manager: new ResourceManager(copy)
  };
}

/**
 * Opens a `.pri` file for reading that follows the file: `reopenPri` makes it
 * read the saved file again, in place of what it had open.
 */
export function followPri(file: string) {
  const registry = registryOf();
  const listeners = new Set<() => void>();
  let opened = openCopy(file);
  const follower: Follower = {
    file: keyOf(file),
    reopen() {
      const next = openCopy(file);
      const previous = opened;
      opened = next;
      removeCopy(previous.folder);
      for (const listener of listeners) {
        listener();
      }
    }
  };
  registry.add(follower);
  return {
    current: () => opened.manager,
    onReopened(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    close() {
      registry.delete(follower);
      removeCopy(opened.folder);
    }
  } satisfies FollowedPri;
}

/** Has every reader that opened the `.pri` file read it again; returns how many did. */
export function reopenPri(file: string) {
  const key = keyOf(file);
  const matching = [...registryOf()].filter(follower => follower.file === key);
  for (const follower of matching) {
    follower.reopen();
  }

  return matching.length;
}

/** The log line for a rebuilt `.pri` file: how many readers opened it again. */
export function resourceLine(file: string) {
  const count = reopenPri(file);
  return count === 0 ? `${file} was rebuilt: the next reader opens the new file` : `${file} was rebuilt: ${count} reader(s) opened it again`;
}
