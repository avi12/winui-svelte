import { z } from "zod";

/** The environment variable that carries the app's declared entries to every thread and child process of a dev run. */
export const DEV_ENTRIES_ENV = "WINUI_DEV_ENTRIES";

/** The environment variable that carries the app's declared page scripts (`dev.pageScripts`), by name to absolute file. */
export const DEV_PAGE_SCRIPTS_ENV = "WINUI_DEV_PAGE_SCRIPTS";

/** The environment variable that carries the declared extension folders (`dev.extension`) as JSON. */
export const DEV_EXTENSION_ENV = "WINUI_DEV_EXTENSION";

const extensionSchema = z.object({
   buildDir: z.string(),
   installDir: z.string() 
});

const declaredSchema = z.record(z.string(), z.string());

function declaredFile({ variable, name, environment }: {
  readonly variable: string;
  readonly name: string;
  readonly environment: NodeJS.ProcessEnv;
}) {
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
  return environment[DEV_ENTRIES_ENV] !== undefined;
}

/**
 * The extension folders `dev.extension` of `winui.config.ts` declares.
 *
 * @param environment - The environment to read; this process's by default.
 * @returns The absolute folders, or `undefined` outside a dev run or when none are declared.
 */
export function devExtensionDirectories(environment: NodeJS.ProcessEnv = process.env) {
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
