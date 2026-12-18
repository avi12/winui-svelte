import { followDevRun } from "#src/dev/attach/follow-dev-run.js";
import { DEV_ENTRIES_ENV, DEV_EXTENSION_ENV, DEV_MODULE_SERVER_ENV, DEV_PAGE_SCRIPTS_ENV, DEV_THREADS_ENV, devRunVariables } from "#src/dev/attach/dev-variables.js";
import type { DevRunConfig, DevThread } from "./dev-run-file.ts";
import { z } from "zod";

const extensionSchema = z.object({
   buildDir: z.string(),
   installDir: z.string(),
   startedAt: z.number().optional()
});

const declaredSchema = z.record(z.string(), z.string());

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

function declaredFile({ variable, name, environment }: {
  readonly variable: string;
  readonly name: string;
  readonly environment: NodeJS.ProcessEnv;
}) {
  followDevRun(environment);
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
  followDevRun(environment);
  return environment[DEV_ENTRIES_ENV] !== undefined;
}

/**
 * The extension folders `dev.extension` of `winui.config.ts` declares.
 *
 * @param environment - The environment to read; this process's by default.
 * @returns The absolute folders, or `undefined` outside a dev run or when none are declared.
 */
export function devExtensionDirectories(environment: NodeJS.ProcessEnv = process.env) {
  followDevRun(environment);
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
