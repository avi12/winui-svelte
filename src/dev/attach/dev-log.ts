import type { IgnoredDevRun } from "#src/dev/workers/dev-run-file.js";
import { DevRunIgnored } from "#src/dev/workers/dev-run-file.js";

/**
 * The dev runtime's own diagnostics: each line goes to stderr and to the
 * `onDevLog` listeners, for an app whose stderr nobody reads (a packaged app
 * the OS started) to write where it can be seen.
 */

/** A line of the dev runtime's diagnostics: a dev run it looked for and ignored. */
export interface DevLogEntry extends IgnoredDevRun {
  /** The line as written to stderr, without its line break. */
  readonly message: string;
  /** The app id it looked for, when the bundle has one. */
  readonly appId?: string | undefined;
}

const listeners = new Set<(entry: DevLogEntry) => void>();

const EXPLANATIONS = {
  [DevRunIgnored.NO_APP_ID]: "the bundle has no app id, so it cannot find the dev run file (build it with `winui build`, or pass `appId` to `buildApp`)",
  [DevRunIgnored.NO_FILE]: "no dev run file",
  [DevRunIgnored.UNREADABLE]: "the dev run file cannot be read",
  [DevRunIgnored.NOT_JSON]: "the dev run file is not JSON",
  [DevRunIgnored.VERSION]: "the dev run file is of another format",
  [DevRunIgnored.SCHEMA]: "the dev run file does not fit the format",
  [DevRunIgnored.PROCESS_ENDED]: "the dev run that wrote the file has ended"
} as const satisfies Record<DevRunIgnored, string>;

/**
 * Calls `listener` with each line of the dev runtime's diagnostics: why a
 * dev run was looked for and ignored (no app id, no file at the path tried,
 * another version, a file that does not fit, a publisher that has ended).
 *
 * @param listener - Called with each line.
 * @returns A function that stops calling it.
 */
export function onDevLog(listener: (entry: DevLogEntry) => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Writes a dev run that was ignored to stderr and the listeners. */
export function reportIgnoredDevRun({ ignored, appId }: { readonly ignored: IgnoredDevRun; readonly appId: string | undefined }) {
  const where = ignored.file === undefined ? "" : ` at ${ignored.file}`;
  const detail = ignored.detail === "" ? "" : ` (${ignored.detail})`;
  const subject = appId === undefined ? "" : ` for ${appId}`;
  const message = `dev: no dev run attached${subject}: ${EXPLANATIONS[ignored.reason]}${where}${detail}`;
  process.stderr.write(`${message}\n`);
  const entry: DevLogEntry = {
    ...ignored,
    message,
    appId
  };
  for (const listener of listeners) {
    listener(entry);
  }
}
