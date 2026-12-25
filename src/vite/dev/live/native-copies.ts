import { createHash } from "node:crypto";
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { threadId } from "node:worker_threads";

/**
 * A loaded `.node` file is locked, and Node loads it once per path: the app's
 * own addons load from a copy, so a build can write the original and the next
 * load is new. The copy is one per process and version of the file, which all
 * its threads share, as they would share the original. An installed addon
 * loads in place: only an install replaces it. So does one that names a
 * library beside it: from another folder Windows would not find that library,
 * or would find another version of it in its own folders.
 */
const INSTALLED = "node_modules";
const COPIES_PREFIX = "winui-svelte-native-";
const LIBRARY_EXTENSION = ".dll";
const NOT_ALLOWED = "EPERM";
const PROBE_SIGNAL = 0;

function isRunning(pid: number) {
  try {
    process.kill(pid, PROBE_SIGNAL);
    return true;
  } catch (error) {
    // Another user's process, which may not be signalled, runs too
    return error instanceof Error && "code" in error && error.code === NOT_ALLOWED;
  }
}

// What is still locked stays for a later run to remove
function removeUnlocked(target: string) {
  try {
    rmSync(target, {
      recursive: true,
      force: true
    });
    return true;
  } catch {
    return false;
  }
}

// The copies of the processes that have ended; a running one may be about to load its own.
function removeOldCopies() {
  const folders = readdirSync(tmpdir()).filter(name => name.startsWith(COPIES_PREFIX));
  for (const name of folders) {
    const pid = Number(name.slice(COPIES_PREFIX.length));
    const isAbandoned = !Number.isInteger(pid) || !isRunning(pid);
    if (isAbandoned) {
      removeUnlocked(path.join(tmpdir(), name));
    }
  }
}

function versionOf(filename: string) {
  const { mtimeNs, size } = statSync(filename, { bigint: true });
  return createHash("sha1").update(`${path.resolve(filename).toLowerCase()}:${mtimeNs}:${size}`).digest("hex");
}

function needsLibraryBeside(filename: string) {
  const libraries = readdirSync(path.dirname(filename)).map(name => name.toLowerCase()).filter(name => name.endsWith(LIBRARY_EXTENSION));
  if (libraries.length === 0) {
    return false;
  }

  // The names of the libraries an image imports are plain text in it
  const image = readFileSync(filename, "latin1").toLowerCase();
  return libraries.some(name => image.includes(name));
}

// The process's copy of an addon as it is on disk now, made by the first thread that asks.
function copyOf(filename: string) {
  const folder = path.join(tmpdir(), `${COPIES_PREFIX}${process.pid}`);
  const copy = path.join(folder, `${versionOf(filename)}-${path.basename(filename)}`);
  if (existsSync(copy)) {
    return copy;
  }

  mkdirSync(folder, { recursive: true });
  // Complete before it has its name, since another thread loads it as soon as it does
  const partial = `${copy}.${threadId}`;
  copyFileSync(filename, partial);
  try {
    renameSync(partial, copy);
  } catch (error) {
    removeUnlocked(partial);

    // Another thread was first, and has it loaded
    if (!existsSync(copy)) {
      throw error;
    }
  }

  return copy;
}

/** Has this thread load the app's own native addons from the process's copies. */
export function loadNativeCopies() {
  removeOldCopies();
  const load = process.dlopen;
  process.dlopen = (module, filename, flags) => {
    const isInstalled = filename.split(path.sep).includes(INSTALLED);
    const isInPlace = isInstalled || needsLibraryBeside(filename);
    load.call(process, module, isInPlace ? filename : copyOf(filename), flags);
  };
}
