import type { z } from "zod";
import type { AppDataEnvironment, AppDataLocation } from "#src/web-apis/files/app-data-folder.js";
import { appDataFile } from "#src/web-apis/files/atomic-file.js";
import type { StorageFile } from "#src/web-apis/files/atomic-file.js";

const FILE_NAME = "recovery.json";
const NOTHING_STAGED = "";

/** What `createRecoveryState` takes. */
export interface RecoveryStateOptions<State> {
  /** What a state read back must match; its values must survive JSON. */
  readonly schema: z.ZodType<State>;

  /** The folder name under `%LOCALAPPDATA%`; the running program's name by default. */
  readonly appName?: string;

  /** Which data folder holds the file (`local` by default). */
  readonly location?: AppDataLocation;

  /** Where the data folders are; the tests give their own. */
  readonly environment?: AppDataEnvironment;

  /** Where the state is kept, instead of `recovery.json` in the data folder. */
  readonly file?: StorageFile;
}

/** The state an app keeps so that its next start can carry on after it ended abnormally. */
export interface RecoveryState<State> {
  /** Writes the state now, replacing the last one; an unchanged state is not written again. */
  stage(state: State): void;

  /** The state that was staged and never cleared, or undefined when there is none or it does not match the schema. */
  recover(): State | undefined;

  /** Drops the state: call it when the app ends normally, or once the user declines it. */
  clear(): void;
}

function parseJson(text: string) {
  try {
    const parsed: unknown = JSON.parse(text);
    return parsed;
  } catch {
    return undefined;
  }
}

/**
 * The app's recovery state, a file that is replaced on every `stage`. A write
 * that returned stays when the process then crashes, hangs or is killed, so
 * nothing has to run at that moment.
 *
 * @param options - The schema, and where the file is.
 * @returns The recovery state.
 */
export function createRecoveryState<State>(options: RecoveryStateOptions<State>) {
  const file = appDataFile({
    fileName: FILE_NAME,
    options
  });
  let writtenText: string | undefined;
  function write(text: string) {
    const isUnchanged = text === writtenText;
    if (isUnchanged) {
      return;
    }

    file.write(text);
    writtenText = text;
  }

  return {
    stage(state) {
      write(JSON.stringify(state));
    },
    recover() {
      const text = file.read();
      const isEmpty = text === undefined || text === NOTHING_STAGED;
      return isEmpty ? undefined : options.schema.safeParse(parseJson(text)).data;
    },
    clear() {
      write(NOTHING_STAGED);
    }
  } satisfies RecoveryState<State>;
}
