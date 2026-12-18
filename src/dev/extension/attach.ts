import { onDevRunChange } from "#src/dev/attach/follow-dev-run.js";
import { devExtensionDirectories, isDevRun } from "#src/dev/workers/dev-entries.js";
import { commitSwap, formatSwapReport, noteUnswappable, rollBackSwap } from "#src/dev/runtime/swap-report.js";
import { planSwap } from "#src/dev/extension/plan.js";
import type { ExtensionSwapResult } from "#src/dev/extension/protocol.js";
import { DevExtensionMessage } from "#src/dev/extension/protocol.js";
import { PageScriptOutcome } from "#src/dev/page-scripts/protocol.js";
import { extensionSwapResultSchema } from "#src/dev/extension/result.js";
import { createHash } from "node:crypto";
import { watch } from "node:fs";
import { mkdir, readdir, readFile, rename, rm, stat, writeFile } from "node:fs/promises";
import path from "node:path";

const QUIET_MILLISECONDS = 300;
const MANIFEST = "manifest.json";
const TEMPORARY_SUFFIX = ".winui-tmp";
const emptyResult = {
  modules: [],
  contentScripts: [],
  problems: []
} satisfies ExtensionSwapResult;

/** What `attachExtension` takes. */
export interface AttachExtensionOptions {
  /** The folder the extension's build writes; defaults to `dev.extension.buildDir` of `winui.config.ts`. */
  readonly buildDir?: string;

  /** The folder the browser loads the extension from; defaults to `dev.extension.installDir`. */
  readonly installDir?: string;

  /**
   * Asks the extension to reload itself (`chrome.runtime.reload()` over the
   * app's native-messaging link). Without `requestSwap` it is called once per
   * settled build that changed a file; with it, only for what an MV3
   * extension cannot take live (the manifest, the service worker's files,
   * manifest-declared content scripts). Never reloads a page of the user's.
   */
  readonly requestReload: () => Promise<void>;

  /**
   * Asks the extension to take the changed files live, with no reload: the
   * link delivers `{ type: "winui-svelte.extension.swap", files }` to the
   * service worker's `shell.handleHostMessage` (`winui-svelte/dev/extension/shell`)
   * and sends back what it returns. A promise of nothing is a swap with no report.
   */
  readonly requestSwap?: (message: { readonly type: string; readonly files: readonly string[] }) => Promise<unknown>;

  /** Files besides the manifest's `background.service_worker` that the service worker imports; a change to one needs a reload. */
  readonly shellFiles?: readonly string[];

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

function hashOf(content: Buffer) {
  return createHash("sha1").update(content).digest("hex");
}

// The hash of the installed copy, or undefined when there is none
async function installedHash(file: string) {
  const content = await readFile(file).catch(() => undefined);
  return content === undefined ? undefined : hashOf(content);
}

// A file the build left before the run started: a handoff of an earlier run, never this run's build
async function isBeforeRun({ file, startedAt }: {
  readonly file: string;
  readonly startedAt: number | undefined;
}) {
  if (startedAt === undefined) {
    return false;
  }

  const { mtimeMs } = await stat(file);
  return mtimeMs < startedAt;
}

// Copies what changed since the last pass (a file seen for the first time, only when it differs from
// the installed one), and removes what the build no longer has. A file older than the run is skipped
async function syncOnce({ buildDir, installDir, hashes, startedAt }: {
  readonly buildDir: string;
  readonly installDir: string;
  readonly hashes: Map<string, string>;
  readonly startedAt: number | undefined;
}) {
  const present = new Set(await filesOf(buildDir));
  const changed: string[] = [];
  const stale: string[] = [];
  for (const file of present) {
    const source = path.join(buildDir, file);
    if (await isBeforeRun({
      file: source,
      startedAt
    })) {
      stale.push(file);
      continue;
    }

    const hash = hashOf(await readFile(source));
    const known = hashes.get(file) ?? await installedHash(path.join(installDir, file));
    hashes.set(file, hash);

    if (known !== hash) {
      changed.push(file);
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
    removed,
    stale
  };
}

/** What `applyChange` needs to take one settled build live or reload for it. */
interface ChangeOptions {
  readonly requestReload: AttachExtensionOptions["requestReload"];
  readonly requestSwap: AttachExtensionOptions["requestSwap"] | undefined;
  readonly copied: readonly string[];
  readonly removed: readonly string[];
  readonly installDir: string;
  readonly shellFiles: readonly string[];
}

// Reloads, or takes the files live, for one settled build; returns the dev log line
async function applyChange({ copied, removed, installDir, shellFiles, requestReload, requestSwap }: ChangeOptions) {
  const changed = [...copied, ...removed];
  const modules = changed.map(file => path.join(installDir, file));
  const extension = {
    copied: copied.length,
    removed: removed.length
  };
  const plan = requestSwap === undefined
    ? {
      kind: "reload",
      reason: undefined
    } as const
    : await planSwap({
      changed,
      installDir,
      shellFiles
    });
  if (plan.kind === "reload") {
    await requestReload();

    if (plan.reason !== undefined) {
      noteUnswappable({
        subject: "extension",
        reason: plan.reason
      });
    }

    return formatSwapReport(
             commitSwap({
      modules,
      extension
    })
           );
  }

  const result = extensionSwapResultSchema.parse(
                   await requestSwap?.({
    type: DevExtensionMessage.SWAP,
    files: plan.files
  }) ?? emptyResult
                 );
  const failed = result.modules.find(module => module.outcome === PageScriptOutcome.ROLLED_BACK);
  if (failed !== undefined) {
    throw new Error(`${failed.name} did not swap: ${failed.error ?? "it threw"}`);
  }

  for (const problem of result.problems) {
    noteUnswappable({
      subject: "extension",
      reason: problem
    });
  }

  return formatSwapReport(
           commitSwap({
    modules,
    pageScripts: result.modules,
    extension: {
      ...extension,
      isReloaded: false
    }
  })
         );
}

/** What an applied change needs besides the files: the shell's imports and how to reach the extension. */
type ChangeLinks = Pick<ChangeOptions, "requestReload" | "requestSwap" | "shellFiles">;

// Watches `from` and copies each settled build to `to`, until closed
async function keepInStep({ from, to, startedAt, isLate, changes, log }: {
  readonly from: string;
  readonly to: string;
  readonly startedAt: number | undefined;
  readonly isLate: boolean;
  readonly changes: ChangeLinks;
  readonly log: (line: string) => void;
}) {
  const hashes = new Map<string, string>();
  const initial = await syncOnce({
    buildDir: from,
    installDir: to,
    hashes,
    startedAt
  });
  log(`extension: ${initial.copied.length} file(s) copied to ${to}`);

  if (initial.stale.length > 0) {
    log(`extension: ${initial.stale.length} file(s) in ${from} predate this dev run; waiting for its build`);
  }

  // A dev run that started after the app: the installed extension is the shipped one, so the first pass applies as a change
  const isChanged = initial.copied.length > 0 || initial.removed.length > 0;
  if (isLate && isChanged) {
    log(
      await applyChange({
        copied: initial.copied,
        removed: initial.removed,
        installDir: to,
        ...changes
      })
    );
  }

  let queue = Promise.resolve();
  let timer: ReturnType<typeof setTimeout> | undefined;

  async function settle() {
    try {
      const { copied, removed } = await syncOnce({
        buildDir: from,
        installDir: to,
        hashes,
        startedAt
      });
      const isUnchanged = copied.length === 0 && removed.length === 0;
      if (isUnchanged) {
        return;
      }

      log(
        await applyChange({
        copied,
        removed,
        installDir: to,
        ...changes
      })
      );
    } catch (error) {
      const failure = error instanceof Error ? error : new Error(String(error));
      rollBackSwap({
        modules: [to],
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
  };
}

/**
 * Keeps a browser extension in step with its build in a dev run: watches
 * `buildDir`, and once a build settles copies the files that changed to
 * `installDir` (each atomically, the manifest last), removes what the build
 * dropped, and calls `requestReload` once. The outcome (files copied,
 * reloaded, or what failed) goes to the dev log and the swap report
 * (`onDevSwap`, `onDevSwapRolledBack`). The first pass copies every file that
 * differs from the installed one and does not reload. A file of `buildDir`
 * older than the dev run is a build an earlier run left behind: it is never
 * copied, and the first pass waits for this run's build. Outside a dev run (in a bundle) it does nothing, until a
 * dev run starts: then it begins as above, and its first pass applies as a
 * change; when the dev run ends it stops, and the installed extension keeps
 * the version it has.
 *
 * @param options - The folders (or the ones `winui.config.ts` declares), `requestReload` and where to log.
 * @returns A handle that stops it.
 */
export async function attachExtension({
 buildDir, installDir, requestReload, requestSwap, shellFiles = [], log = line => process.stderr.write(
                                                                                                                           `${line}
`
                                                                                                                         ) 
}: AttachExtensionOptions) {
  let running: {
     readonly key: string;
     close(): void 
  } | undefined;
  async function follow(isLate: boolean) {
    const declared = devExtensionDirectories();
    const startedAt = declared?.startedAt;
    const from = buildDir ?? declared?.buildDir;
    const to = installDir ?? declared?.installDir;
    const isActive = isDevRun() && from !== undefined && to !== undefined;
    const key = isActive ? `${from}
${to}` : undefined;
    const isSame = key === running?.key;
    if (isSame) {
      return;
    }

    if (running !== undefined) {
      running.close();
      running = undefined;
      log("extension: the dev run ended; the installed extension keeps the version it has");
    }

    if (key === undefined || from === undefined || to === undefined) {
      return;
    }

    running = {
      key,
      ...await keepInStep({
        from,
        to,
        startedAt,
        isLate,
        changes: {
          shellFiles,
          requestReload,
          requestSwap
        },
        log
      })
    };
  }

  await follow(false);
  let queue = Promise.resolve();
  const stopFollowing = onDevRunChange(() => {
    queue = queue.then(() => follow(true));
  });
  return {
    close() {
      stopFollowing();
      running?.close();
      running = undefined;
    }
  } satisfies ExtensionHandle;
}
