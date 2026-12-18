import { z } from "zod";

/** The environment variable that carries the app's declared entries to every thread and child process of a dev run. */
export const DEV_ENTRIES_ENV = "WINUI_DEV_ENTRIES";

const entriesSchema = z.record(z.string(), z.string());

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
  const raw = environment[DEV_ENTRIES_ENV];
  if (raw === undefined) {
    return undefined;
  }

  try {
    return entriesSchema.parse(JSON.parse(raw))[name];
  } catch {
    return undefined;
  }
}
