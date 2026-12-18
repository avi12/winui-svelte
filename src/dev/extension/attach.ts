import { devExtensionDirectories, isDevRun } from "#src/dev/workers/dev-entries.js";
import { commitSwap, formatSwapReport, rollBackSwap } from "#src/dev/runtime/swap-report.js";
import { createHash } from "node:crypto";
import { watch } from "node:fs";
import { mkdir, readdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";

const QUIET_MILLISECONDS = 300;
const MANIFEST = "manifest.json";
const TEMPORARY_SUFFIX = ".winui-tmp";

/** What `attachExtension` takes. */
export interface AttachExtensionOptions {
  /** The folder the extension's build writes; defaults to `dev.extension.buildDir` of `winui.config.ts`. */
  readonly buildDir?: string;

  /** The folder the browser loads the extension from; defaults to `dev.extension.installDir`. */
  readonly installDir?: string;

  /**
   * Asks the extension to reload itself (`chrome.runtime.reload()` over the
   * app's native-messaging link). Called once per settled build that changed
   * a file; never reloads a page of the user's.
   */
  readonly requestReload: () => Promise<void>;

  /** Where a dev run prints its lines; this process's stderr by default. */
  readonly log?: (line: string) => void;
}

/** An extension kept in sync with its build. */
export interface ExtensionHandle {
  /** Stops watching. */
  close(): void;
}

async function filesOf(directory: string) {
  const entries = await readdir(directory, {
    recursive: true,
    withFileTypes: true
  }).catch(() => []);
  return entries.filter(entry => entry.isFile()).map(entry => path.relative(directory, path.join(entry.parentPath, entry.name)));
}

function manifestLast(files: readonly string[]) {
  return [...files.filter(file => file !== MANIFEST), ...files.filter(file => file === MANIFEST)];
}

async function copyAtomically({ from, to }: {
  readonly from: string;
  readonly to: string;
}) {
  await mkdir(path.dirname(to), { recursive: true });
  const temporary = `${to}${TEMPORARY_SUFFIX}`;
  await writeFile(temporary, await readFile(from));
  await rename(temporary, to);
}

// Copies what changed since the last pass, and removes what the build no longer has.
async function syncOnce({ buildDir, installDir, hashes }: {
  readonly buildDir: string;
  readonly installDir: string;
  readonly hashes: Map<string, string>;
}) {
  const present = new Set(await filesOf(buildDir));
  const changed: string[] = [];
  for (const file of present) {
    const hash = createHash("sha1").update(await readFile(path.join(buildDir, file))).digest("hex");
    if (hashes.get(file) !== hash) {
      changed.push(file);
      hashes.set(file, hash);
    }
  }

  for (const file of manifestLast(changed)) {
    await copyAtomically({
      from: path.join(buildDir, file),
      to: path.join(installDir, file)
    });
  }

  const removed = [...hashes.keys()].filter(file => !present.has(file));
  for (const file of removed) {
    hashes.delete(file);
    await rm(path.join(installDir, file), { force: true });
  }

  return {
    copied: changed,
    removed
  };
}

/**
 * Keeps a browser extension in step with its build in a dev run: watches
 * `buildDir`, and once a build settles copies the files that changed to
 * `installDir` (each atomically, the manifest last), removes what the build
 * dropped, and calls `requestReload` once. The outcome (files copied,
 * reloaded, or what failed) goes to the dev log and the swap report
 * (`onDevSwap`, `onDevSwapRolledBack`). The first pass copies everything and
 * does not reload. Outside a dev run (in a bundle) it does nothing.
 *
 * @param options - The folders (or the ones `winui.config.ts` declares), `requestReload` and where to log.
 * @returns A handle that stops it.
 */
export async function attachExtension({ buildDir, installDir, requestReload, log = line => process.stderr.write(`${line}\n`) }: AttachExtensionOptions) {
  const declared = devExtensionDirectories();
  const from = buildDir ?? declared?.buildDir;
  const to = installDir ?? declared?.installDir;
  const isActive = isDevRun() && from !== undefined && to !== undefined;
  if (!isActive) {
    return { close: () => undefined } satisfies ExtensionHandle;
  }

  const hashes = new Map<string, string>();
  const initial = await syncOnce({
    buildDir: from,
    installDir: to,
    hashes
  });
  log(`extension: ${initial.copied.length} file(s) copied to ${to}`);

  let queue = Promise.resolve();
  let timer: ReturnType<typeof setTimeout> | undefined;

  async function settle() {
    try {
      const { copied, removed } = await syncOnce({
        buildDir: from ?? "",
        installDir: to ?? "",
        hashes
      });
      const isUnchanged = copied.length === 0 && removed.length === 0;
      if (isUnchanged) {
        return;
      }

      await requestReload();
      log(
        formatSwapReport(
            commitSwap({
        modules: copied.map(file => path.join(to ?? "", file)),
        extension: {
          copied: copied.length,
          removed: removed.length
        }
      })
          )
      );
    } catch (error) {
      const failure = error instanceof Error ? error : new Error(String(error));
      rollBackSwap({
        modules: [to ?? ""],
        error: failure
      });
      log(`extension: ${failure.message}\nthe extension goes on with the version it had`);
    }
  }

  const watcher = watch(from, { recursive: true }, () => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      queue = queue.then(settle);
    }, QUIET_MILLISECONDS);
  });
  // The loop ends when its work does, never kept up by a watcher
  watcher.unref();
  return {
    close() {
      clearTimeout(timer);
      watcher.close();
    }
  } satisfies ExtensionHandle;
}
