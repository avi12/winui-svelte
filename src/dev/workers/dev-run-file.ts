import { appDataFolder } from "#src/web-apis/files/app-data-folder.js";
import { atomicFile } from "#src/web-apis/files/atomic-file.js";
import { readFileSync, rmSync } from "node:fs";
import { homedir } from "node:os";
import path from "node:path";
import { isMainThread } from "node:worker_threads";
import { z } from "zod";

/** The format of the dev run file; a runtime ignores a file of another version. */
export const DEV_RUN_FILE_VERSION = 1;

/** The threads of an app that `loadThreadModule` loads from a dev run. */
export const DevThread = {
  MAIN: "main",
  UI: "ui"
} as const;
/** One of the values of `DevThread`. */
export type DevThread = typeof DevThread[keyof typeof DevThread];

const UNSAFE_FILE_CHARACTERS = /[^\w.-]/gu;
const NO_SUCH_PROCESS = "ESRCH";
const SCHEMA_ISSUES_SHOWN = 3;

/** Why a runtime that looked for a dev run ignored it (`onDevLog`). */
export const DevRunIgnored = {
  /** The bundle has no app id: built without `manifest.id` (or by `buildApp` without `appId`). */
  NO_APP_ID: "no-app-id",
  /** No dev run file at the path tried. */
  NO_FILE: "no-file",
  /** The file is there and cannot be read. */
  UNREADABLE: "unreadable",
  /** The file is not JSON. */
  NOT_JSON: "not-json",
  /** The file is of a format this runtime does not read. */
  VERSION: "version",
  /** The file does not fit the format. */
  SCHEMA: "schema",
  /** The process that published the run has ended. */
  PROCESS_ENDED: "process-ended",
  /** A dev worker (`spawnWorker`) could not load its entry from the run, so it runs its bundle. */
  WORKER_FELL_BACK: "worker-fell-back",
  /** A module the run serves differently could not be evaluated again when the run took the thread over; it keeps its code. */
  SWAP_FAILED: "swap-failed",
  /** A thread's modules no longer agreed, so its module graph was rebuilt in place (`recovery.ts`). */
  GRAPH_REBUILT: "graph-rebuilt"
} as const;
/** One of the values of `DevRunIgnored`. */
export type DevRunIgnored = typeof DevRunIgnored[keyof typeof DevRunIgnored];

/** A dev run a runtime looked for and ignored, with why. */
export interface IgnoredDevRun {
  readonly reason: DevRunIgnored;
  /** What was found: the error code, the version or the fields that do not fit. */
  readonly detail: string;
  /** The dev run file tried, when there is one. */
  readonly file?: string | undefined;
}

const versionSchema = z.object({ version: z.unknown() });

const devRunSchema = z.object({
  entries: z.record(z.string(), z.string()).optional(),
  pageScripts: z.record(z.string(), z.string()).optional(),
  extension: z.object({
    buildDir: z.string(),
    installDir: z.string(),
    startedAt: z.number().optional()
  }).optional(),
  threads: z.object({
    [DevThread.MAIN]: z.string().optional(),
    [DevThread.UI]: z.string().optional()
  }).optional(),
  moduleServer: z.string().optional(),
  control: z.string().optional()
});

const fileSchema = devRunSchema.extend({
  version: z.literal(DEV_RUN_FILE_VERSION),
  pid: z.number().int()
});

/**
 * What a dev run declares, as absolute paths: what `winui dev` and `startDev`
 * hand the processes they start through the environment, and what an app the
 * OS started finds in the dev run file (`attachDevRun`, `findDevRun`).
 */
export interface DevRunConfig {
  /** The source of each entry of `build.entries`, by name. */
  readonly entries?: Readonly<Record<string, string>> | undefined;

  /** The built file of each page script of `dev.pageScripts`, by name. */
  readonly pageScripts?: Readonly<Record<string, string>> | undefined;

  /** The folders of `dev.extension`. */
  readonly extension?: {
    readonly buildDir: string;
    readonly installDir: string;
    /** When the run started (epoch milliseconds): a file of `buildDir` older than this is a build of an earlier run. */
    readonly startedAt?: number | undefined;
  } | undefined;

  /** The source of each thread (`dev.threads`, by default the `main` and `window` entrypoints). */
  readonly threads?: {
    readonly [DevThread.MAIN]?: string | undefined;
    readonly [DevThread.UI]?: string | undefined;
  } | undefined;

  /** The named pipe on which the dev module server serves threads (`loadThreadModule`) and dev workers (`spawnWorker`, `spawnEntryProcess`). */
  readonly moduleServer?: string | undefined;

  /** The start of the names of the pipes on which `winui part` reaches the processes of this run that have parts. */
  readonly control?: string | undefined;
}

// A loose dev run config, checked; `undefined` when it does not fit
function parseDevRun(value: unknown) {
  const parsed = devRunSchema.safeParse(value);
  return parsed.success ? parsed.data : undefined;
}

/**
 * Where the dev run of an app is published:
 * `%LOCALAPPDATA%\winui-svelte\dev\<app id>.json`.
 *
 * @param appId - The app's id (`manifest.id` of `winui.config.ts`, by default the `package.json` name).
 * @param environment - Where `LOCALAPPDATA` is read; this process's by default.
 * @returns The path.
 */
export function devRunFilePath({ appId, environment = process.env }: {
  readonly appId: string;
  readonly environment?: NodeJS.ProcessEnv;
}) {
  const folder = appDataFolder({
    appName: "winui-svelte",
    environment: {
      localAppData: localAppDataOf(environment)
    }
  });
  return path.join(folder, "dev", `${appId.replace(UNSAFE_FILE_CHARACTERS, "_")}.json`);
}

// %LOCALAPPDATA%, or the profile's own folder when a process was started without it
// (an app Windows restarts after a crash or an update may get a sparse environment)
function localAppDataOf(environment: NodeJS.ProcessEnv) {
  const declared = environment["LOCALAPPDATA"];
  const hasDeclared = declared !== undefined && declared !== "";
  if (hasDeclared) {
    return declared;
  }

  const profile = environment["USERPROFILE"];
  const hasProfile = profile !== undefined && profile !== "";
  return path.join(hasProfile ? profile : homedir(), "AppData", "Local");
}

function errorCode(error: unknown) {
  return error instanceof Error && "code" in error ? String(error.code) : String(error);
}

/**
 * Whether a process runs, and the error the check met.
 *
 * @param pid - Its id.
 * @returns `isAlive`, false once it has ended, and `code`, the error of the check (`EPERM`: it runs, as another user's or a protected process).
 */
function processState(pid: number) {
  try {
    process.kill(pid, 0);
    return { isAlive: true };
  } catch (error) {
    const code = errorCode(error);
    return {
      isAlive: code !== NO_SUCH_PROCESS,
      code
    };
  }
}

/**
 * Whether a process runs.
 *
 * @param pid - Its id.
 * @returns False once it has ended.
 */
export function isAlive(pid: number) {
  return processState(pid).isAlive;
}

function readFile(file: string) {
  const text = atomicFile(file).read();
  if (text === undefined) {
    return undefined;
  }

  try {
    const parsed = fileSchema.safeParse(JSON.parse(text));
    return parsed.success ? parsed.data : undefined;
  } catch {
    return undefined;
  }
}

function ignored({ reason, detail, file }: IgnoredDevRun) {
  return {
    ignored: {
      reason,
      detail,
      file
    }
  };
}

function readText(file: string) {
  try {
    return { text: readFileSync(file, "utf8") };
  } catch (error) {
    return { code: errorCode(error) };
  }
}

function parseJson(text: string) {
  try {
    return { value: z.unknown().parse(JSON.parse(text)) };
  } catch (error) {
    return { error: error instanceof Error ? error.message : String(error) };
  }
}

/**
 * Looks for the dev run a dev server published for an app, read
 * synchronously, and says why when it is ignored.
 *
 * @param appId - The app's id.
 * @param environment - Where `LOCALAPPDATA` is read; this process's by default.
 * @returns The publisher's id and the config, or what was ignored and why (`ignored`).
 */
export function inspectDevRun({ appId, environment = process.env }: {
  readonly appId: string;
  readonly environment?: NodeJS.ProcessEnv;
}) {
  const file = devRunFilePath({
    appId,
    environment
  });
  const read = readText(file);
  if ("code" in read) {
    const isMissing = read.code === "ENOENT";
    return ignored({
      reason: isMissing ? DevRunIgnored.NO_FILE : DevRunIgnored.UNREADABLE,
      detail: read.code,
      file
    });
  }

  const json = parseJson(read.text);
  if ("error" in json) {
    return ignored({
      reason: DevRunIgnored.NOT_JSON,
      detail: json.error,
      file
    });
  }

  const version = versionSchema.safeParse(json.value);
  const isOtherVersion = !version.success || version.data.version !== DEV_RUN_FILE_VERSION;
  if (isOtherVersion) {
    return ignored({
      reason: DevRunIgnored.VERSION,
      detail: `version ${JSON.stringify(version.data?.version)}, this runtime reads ${DEV_RUN_FILE_VERSION}`,
      file
    });
  }

  const parsed = fileSchema.safeParse(json.value);
  if (!parsed.success) {
    return ignored({
      reason: DevRunIgnored.SCHEMA,
      detail: parsed.error.issues.slice(0, SCHEMA_ISSUES_SHOWN).map(issue => `${issue.path.join(".")}: ${issue.message}`).join("; "),
      file
    });
  }

  const state = processState(parsed.data.pid);
  if (!state.isAlive) {
    return ignored({
      reason: DevRunIgnored.PROCESS_ENDED,
      detail: `pid ${parsed.data.pid}: ${state.code ?? ""}`,
      file
    });
  }

  // The schema drops `version` and `pid`
  const config = parseDevRun(parsed.data);
  return config === undefined ? ignored({
    reason: DevRunIgnored.SCHEMA,
    detail: "the config does not fit",
    file
  }) : {
    pid: parsed.data.pid,
    config
  };
}

/**
 * The dev run a dev server published for an app, with the id of the process
 * that publishes it, read synchronously.
 *
 * @param appId - The app's id.
 * @param environment - Where `LOCALAPPDATA` is read; this process's by default.
 * @returns The publisher's id and the config, or `undefined` when no file is there, it is of another version, or its publisher has ended.
 */
function readLiveDevRun(options: {
  readonly appId: string;
  readonly environment?: NodeJS.ProcessEnv;
}) {
  const found = inspectDevRun(options);
  return "ignored" in found ? undefined : found;
}

/**
 * The dev run a dev server published for an app, read once and synchronously.
 *
 * @param appId - The app's id.
 * @param environment - Where `LOCALAPPDATA` is read; this process's by default.
 * @returns The config, or `undefined` when no file is there, it is of another version, or the process that wrote it has ended.
 */
export function findDevRun(options: {
  readonly appId: string;
  readonly environment?: NodeJS.ProcessEnv;
}) {
  return readLiveDevRun(options)?.config;
}

// The listener that removes each published file at exit, by file: a dev run that publishes again (a new server generation's config) replaces it
// The host and the window of one run publish the same sources; a run of another checkout publishes its own
function isSameRun({ held, config }: {
  readonly held: {
     readonly entries?: unknown;
     readonly threads?: unknown 
  };
  readonly config: DevRunConfig;
}) {
  return JSON.stringify([held.entries, held.threads]) === JSON.stringify([config.entries, config.threads]);
}

const exitListeners = new Map<string, () => void>();

/**
 * Publishes a dev run for apps the OS starts: writes the dev run file
 * atomically, with this process's id, and removes it when this process exits
 * (unless a later dev run replaced it). Only the main thread removes it at
 * exit: a worker thread has this process's id too, and its own exit (a server
 * generation that was replaced) must never take the file from the apps that
 * follow the run. A second write of the same file replaces the first.
 *
 * @param appId - The app's id.
 * @param config - What the dev run declares.
 * @param environment - Where `LOCALAPPDATA` is read; this process's by default.
 * @returns A function that removes the file now.
 */
export function writeDevRunFile({ appId, config, environment = process.env }: {
  readonly appId: string;
  readonly config: DevRunConfig;
  readonly environment?: NodeJS.ProcessEnv;
}) {
  const file = devRunFilePath({
    appId,
    environment
  });
  const holder = readFile(file);
  const isOtherRunLive = holder !== undefined && holder.pid !== process.pid && isAlive(holder.pid)
    && !isSameRun({
       held: holder,
       config 
    });
  if (isOtherRunLive) {
    // Another checkout of this app is running: its file is its own, and ours would take it from it
    return () => undefined;
  }

  atomicFile(file).write(
    JSON.stringify({
      version: DEV_RUN_FILE_VERSION,
      pid: process.pid,
      ...config
    })
  );
  const previous = exitListeners.get(file);
  if (previous !== undefined) {
    process.off("exit", previous);
  }

  function remove() {
    process.off("exit", remove);
    exitListeners.delete(file);
    const isOwn = readFile(file)?.pid === process.pid;
    if (isOwn) {
      rmSync(file, { force: true });
    }
  }

  if (isMainThread) {
    exitListeners.set(file, remove);
    process.once("exit", remove);
  }

  return remove;
}
