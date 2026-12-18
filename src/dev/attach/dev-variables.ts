import type { DevRunConfig } from "#src/dev/workers/dev-run-file.js";

/** The environment variable that carries the app's declared entries to every thread and child process of a dev run. */
export const DEV_ENTRIES_ENV = "WINUI_DEV_ENTRIES";

/** The environment variable that carries the app's declared page scripts (`dev.pageScripts`), by name to absolute file. */
export const DEV_PAGE_SCRIPTS_ENV = "WINUI_DEV_PAGE_SCRIPTS";

/** The environment variable that carries the declared extension folders (`dev.extension`) as JSON. */
export const DEV_EXTENSION_ENV = "WINUI_DEV_EXTENSION";

/** The environment variable that carries the source of each thread (`dev.threads`) as JSON. */
export const DEV_THREADS_ENV = "WINUI_DEV_THREADS";

/** The environment variable that carries the named pipe of the dev module server, for an app the dev run did not start. */
export const DEV_MODULE_SERVER_ENV = "WINUI_DEV_MODULE_SERVER";

/**
 * The environment variable that marks a dev run's variables as published by
 * the app itself, which found the run by its id: a worker inherits them, and
 * follows the runs as the app does rather than taking them for the run that
 * started it.
 */
export const DEV_ATTACHED_ENV = "WINUI_DEV_ATTACHED";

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
 * Removes the variables of a dev run, for a run that ended.
 *
 * @param environment - Where they were published.
 */
export function clearDevRunVariables(environment: NodeJS.ProcessEnv) {
  for (const name of [DEV_ENTRIES_ENV, DEV_PAGE_SCRIPTS_ENV, DEV_EXTENSION_ENV, DEV_THREADS_ENV, DEV_MODULE_SERVER_ENV, DEV_ATTACHED_ENV]) {
    delete environment[name];
  }
}
