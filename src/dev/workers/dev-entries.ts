import type { DevRunConfig, DevThread } from "./dev-run-file.ts";
import { findDevRun } from "./dev-run-file.ts";
import { z } from "zod";

declare global {
  /** The app's id (`manifest.id` of winui.config.ts), which `winui build` writes into the bundle; undeclared elsewhere. */
  var __WINUI_APP_ID__: string | undefined;
}

/** The environment variable that carries the app's declared entries to every thread and child process of a dev run. */
export const DEV_ENTRIES_ENV = "WINUI_DEV_ENTRIES";

/** The environment variable that carries the app's declared page scripts (`dev.pageScripts`), by name to absolute file. */
export const DEV_PAGE_SCRIPTS_ENV = "WINUI_DEV_PAGE_SCRIPTS";

/** The environment variable that carries the declared extension folders (`dev.extension`) as JSON. */
const DEV_EXTENSION_ENV = "WINUI_DEV_EXTENSION";

/** The environment variable that carries the source of each thread (`dev.threads`) as JSON. */
const DEV_THREADS_ENV = "WINUI_DEV_THREADS";

/** The environment variable that carries the named pipe of the dev module server, for an app the dev run did not start. */
export const DEV_MODULE_SERVER_ENV = "WINUI_DEV_MODULE_SERVER";

const extensionSchema = z.object({
   buildDir: z.string(),
   installDir: z.string() 
});

const declaredSchema = z.record(z.string(), z.string());

let hasLookedForDevRun = false;

/**
 * The environment variables that carry a dev run.
 *
 * @param config - What the dev run declares.
 * @returns The variables by name; `WINUI_DEV_ENTRIES` is always there, since it marks a dev run.
 */
export function devRunVariables(config: DevRunConfig) {
  const { entries = {}, pageScripts = {}, extension, threads, moduleServer } = config;
  return {
    [DEV_ENTRIES_ENV]: JSON.stringify(entries),
    [DEV_PAGE_SCRIPTS_ENV]: JSON.stringify(pageScripts),
    ...extension !== undefined && {
      [DEV_EXTENSION_ENV]: JSON.stringify(extension)
    },
    ...threads !== undefined && {
      [DEV_THREADS_ENV]: JSON.stringify(threads)
    },
    ...moduleServer !== undefined && {
      [DEV_MODULE_SERVER_ENV]: moduleServer
    }
  };
}

/**
 * Makes this process a dev run, as if `winui dev` had started it: for an app
 * the OS started (an installed app a hotkey opens) while a dev server runs.
 * `spawnWorker`, `spawnEntryProcess`, `attachPageScript`, `attachExtension`,
 * `devParts` and `isDevRun` then read `config`, and the worker threads and
 * child processes started after this inherit it. Call it before them. Without
 * this call an app that `winui build` bundled finds the dev run file on its
 * own (`findDevRun`).
 *
 * @param config - What the dev run declares (`findDevRun` reads what a dev server published).
 * @returns True when it attached; false when this process was started with a dev run, which wins.
 */
export function attachDevRun(config: DevRunConfig) {
  if (process.env[DEV_ENTRIES_ENV] !== undefined) {
    return false;
  }

  Object.assign(process.env, devRunVariables(config));
  return true;
}

function bakedAppId() {
  return typeof __WINUI_APP_ID__ === "string" ? __WINUI_APP_ID__ : undefined;
}

// Once per process, on the first read of a dev part and never at import: an
// app the OS started has no variables, so it looks for the file a dev server
// published for its id. A bundle without a baked id never touches the disk
function lookForDevRun(environment: NodeJS.ProcessEnv) {
  const isOwnEnvironment = environment === process.env;
  if (!isOwnEnvironment || hasLookedForDevRun) {
    return;
  }

  hasLookedForDevRun = true;
  const appId = bakedAppId();
  const isStarted = environment[DEV_ENTRIES_ENV] !== undefined;
  if (appId === undefined || isStarted) {
    return;
  }

  const found = findDevRun({ appId });
  if (found !== undefined) {
    attachDevRun(found);
  }
}

function declaredFile({ variable, name, environment }: {
  readonly variable: string;
  readonly name: string;
  readonly environment: NodeJS.ProcessEnv;
}) {
  lookForDevRun(environment);
  const raw = environment[variable];
  if (raw === undefined) {
    return undefined;
  }

  try {
    return declaredSchema.parse(JSON.parse(raw))[name];
  } catch {
    return undefined;
  }
}

/**
 * The source file of a declared entry in this dev run.
 *
 * @param name - The entry's name, as in `build.entries` of `winui.config.ts`.
 * @param environment - The environment to read; this process's by default.
 * @returns The absolute path of the entry's source, or `undefined` outside a dev run or for a name the app did not declare.
 */
export function devEntrySource({ name, environment = process.env }: {
  readonly name: string;
  readonly environment?: NodeJS.ProcessEnv;
}) {
  return declaredFile({
    variable: DEV_ENTRIES_ENV,
    name,
    environment
  });
}

/**
 * The built file of a declared page script in this dev run.
 *
 * @param name - The script's name, as in `dev.pageScripts` of `winui.config.ts`.
 * @param environment - The environment to read; this process's by default.
 * @returns The absolute path, or `undefined` outside a dev run or for a name the app did not declare.
 */
export function devPageScriptFile({ name, environment = process.env }: {
  readonly name: string;
  readonly environment?: NodeJS.ProcessEnv;
}) {
  return declaredFile({
    variable: DEV_PAGE_SCRIPTS_ENV,
    name,
    environment
  });
}

/**
 * Whether this process belongs to a dev run (`startDev` or `winui dev` published the declared parts).
 *
 * @param environment - The environment to read; this process's by default.
 * @returns True in a dev run, false in a bundle.
 */
export function isDevRun(environment: NodeJS.ProcessEnv = process.env) {
  lookForDevRun(environment);
  return environment[DEV_ENTRIES_ENV] !== undefined;
}

/**
 * The extension folders `dev.extension` of `winui.config.ts` declares.
 *
 * @param environment - The environment to read; this process's by default.
 * @returns The absolute folders, or `undefined` outside a dev run or when none are declared.
 */
export function devExtensionDirectories(environment: NodeJS.ProcessEnv = process.env) {
  lookForDevRun(environment);
  const raw = environment[DEV_EXTENSION_ENV];
  if (raw === undefined) {
    return undefined;
  }

  try {
    return extensionSchema.parse(JSON.parse(raw));
  } catch {
    return undefined;
  }
}

/**
 * Where a thread of an app the dev run did not start loads its code from.
 *
 * @param thread - Which thread.
 * @returns The thread's source and the module server's pipe, or `undefined` when no dev run with a module server declares it.
 */
export function devThreadSource(thread: DevThread) {
  const file = declaredFile({
    variable: DEV_THREADS_ENV,
    name: thread,
    environment: process.env
  });
  const pipe = process.env[DEV_MODULE_SERVER_ENV];
  const isServed = file !== undefined && pipe !== undefined;
  return isServed ? {
    file,
    pipe
  } : undefined;
}
