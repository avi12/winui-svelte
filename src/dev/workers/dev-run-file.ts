import { appDataFolder } from "#src/web-apis/files/app-data-folder.js";
import { atomicFile } from "#src/web-apis/files/atomic-file.js";
import { existsSync, rmSync } from "node:fs";
import path from "node:path";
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

const devRunSchema = z.object({
  entries: z.record(z.string(), z.string()).optional(),
  pageScripts: z.record(z.string(), z.string()).optional(),
  extension: z.object({
    buildDir: z.string(),
    installDir: z.string()
  }).optional(),
  threads: z.object({
    [DevThread.MAIN]: z.string().optional(),
    [DevThread.UI]: z.string().optional()
  }).optional(),
  moduleServer: z.string().optional()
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
  } | undefined;

  /** The source of each thread (`dev.threads`, by default the `main` and `window` entrypoints). */
  readonly threads?: {
    readonly [DevThread.MAIN]?: string | undefined;
    readonly [DevThread.UI]?: string | undefined;
  } | undefined;

  /** The named pipe on which the dev module server serves threads (`loadThreadModule`) and dev workers (`spawnWorker`, `spawnEntryProcess`). */
  readonly moduleServer?: string | undefined;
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
      localAppData: environment["LOCALAPPDATA"]
    }
  });
  return path.join(folder, "dev", `${appId.replace(UNSAFE_FILE_CHARACTERS, "_")}.json`);
}

/**
 * Whether a process runs.
 *
 * @param pid - Its id.
 * @returns False once it has ended.
 */
export function isAlive(pid: number) {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    // EPERM: it runs, as another user's process
    return !(error instanceof Error && "code" in error && error.code === NO_SUCH_PROCESS);
  }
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

/**
 * The dev run a dev server published for an app, with the id of the process
 * that publishes it, read synchronously.
 *
 * @param appId - The app's id.
 * @param environment - Where `LOCALAPPDATA` is read; this process's by default.
 * @returns The publisher's id and the config, or `undefined` when no file is there, it is of another version, or its publisher has ended.
 */
export function readLiveDevRun({ appId, environment = process.env }: {
  readonly appId: string;
  readonly environment?: NodeJS.ProcessEnv;
}) {
  const file = devRunFilePath({
    appId,
    environment
  });
  if (!existsSync(file)) {
    return undefined;
  }

  const found = readFile(file);
  const isLive = found !== undefined && isAlive(found.pid);
  if (!isLive) {
    return undefined;
  }

  // The schema drops `version` and `pid`
  const config = parseDevRun(found);
  return config === undefined ? undefined : {
    pid: found.pid,
    config
  };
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

/**
 * Publishes a dev run for apps the OS starts: writes the dev run file
 * atomically, with this process's id, and removes it when this process exits
 * (unless a later dev run replaced it).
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
  atomicFile(file).write(
    JSON.stringify({
      version: DEV_RUN_FILE_VERSION,
      pid: process.pid,
      ...config
    })
  );
  function remove() {
    process.off("exit", remove);
    const isOwn = readFile(file)?.pid === process.pid;
    if (isOwn) {
      rmSync(file, { force: true });
    }
  }

  process.once("exit", remove);
  return remove;
}
