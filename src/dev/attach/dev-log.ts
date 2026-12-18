import type { IgnoredDevRun } from "#src/dev/workers/dev-run-file.js";
import { DevRunIgnored } from "#src/dev/workers/dev-run-file.js";

/**
 * The dev runtime's own diagnostics: each line goes to stderr and to the
 * `onDevLog` listeners, for an app whose stderr nobody reads (a packaged app
 * the OS started) to write where it can be seen.
 */

/** A line of the dev runtime's diagnostics: a dev run it looked for and ignored, or a dev worker that runs its bundle. */
export interface DevLogEntry extends IgnoredDevRun {
  /** The line as written to stderr, without its line break. */
  readonly message: string;
  /** The app id it looked for, when the bundle has one. */
  readonly appId?: string | undefined;
}

const LISTENERS_KEY = Symbol.for("winui-svelte.dev.log-listeners");

function isListeners(value: unknown): value is Set<(entry: DevLogEntry) => void> {
  return value instanceof Set;
}

// One set per realm: a thread loaded from a dev run holds this package twice,
// and the app listens through its bundle's copy
function listeners() {
  const existing: unknown = Object.getOwnPropertyDescriptor(globalThis, LISTENERS_KEY)?.value;
  if (isListeners(existing)) {
    return existing;
  }

  const created = new Set<(entry: DevLogEntry) => void>();
  Object.defineProperty(globalThis, LISTENERS_KEY, { value: created });
  return created;
}

function emit(entry: DevLogEntry) {
  process.stderr.write(`${entry.message}\n`);
  for (const listener of listeners()) {
    listener(entry);
  }
}

const EXPLANATIONS = {
  [DevRunIgnored.NO_APP_ID]: "the bundle has no app id, so it cannot find the dev run file (build it with `winui build`, or pass `appId` to `buildApp`)",
  [DevRunIgnored.NO_FILE]: "no dev run file",
  [DevRunIgnored.UNREADABLE]: "the dev run file cannot be read",
  [DevRunIgnored.NOT_JSON]: "the dev run file is not JSON",
  [DevRunIgnored.VERSION]: "the dev run file is of another format",
  [DevRunIgnored.SCHEMA]: "the dev run file does not fit the format",
  [DevRunIgnored.PROCESS_ENDED]: "the dev run that wrote the file has ended",
  [DevRunIgnored.WORKER_FELL_BACK]: "a dev worker could not load its entry from the dev run, so it runs its bundle",
  [DevRunIgnored.SWAP_FAILED]: "a module could not be evaluated again from the dev run, so it keeps the code it had",
  [DevRunIgnored.GRAPH_REBUILT]: "a thread's modules no longer agreed, so its module graph was rebuilt in place, its state and native objects kept"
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
  const all = listeners();
  all.add(listener);
  return () => {
    all.delete(listener);
  };
}

/** Writes a dev run that was ignored to stderr and the listeners. */
export function reportIgnoredDevRun({ ignored, appId }: { readonly ignored: IgnoredDevRun; readonly appId: string | undefined }) {
  const where = ignored.file === undefined ? "" : ` at ${ignored.file}`;
  const detail = ignored.detail === "" ? "" : ` (${ignored.detail})`;
  const subject = appId === undefined ? "" : ` for ${appId}`;
  const message = `dev: no dev run attached${subject}: ${EXPLANATIONS[ignored.reason]}${where}${detail}`;
  emit({
    ...ignored,
    message,
    appId
  });
}

/**
 * Writes a dev worker that runs its bundle, since its entry did not load from
 * the dev run, to stderr and the listeners.
 */
export function reportWorkerFallback({ entry, detail }: { readonly entry: string; readonly detail: string }) {
  emit({
    reason: DevRunIgnored.WORKER_FELL_BACK,
    detail,
    message: `dev: the ${entry} worker runs its bundle: ${detail}`
  });
}

/**
 * Writes a module that a dev run's revalidation could not evaluate again,
 * and that keeps its code, to stderr and the listeners.
 */
export function reportSwapFailure({ file, detail }: { readonly file: string; readonly detail: string }) {
  emit({
    reason: DevRunIgnored.SWAP_FAILED,
    detail: `${file}: ${detail}`,
    message: `dev: ${file} keeps the code it had: ${detail}`
  });
}

/**
 * Writes a thread's module graph rebuilt in place (`recovery.ts`), or a
 * rebuild that failed and left the thread its modules, to stderr and the
 * listeners.
 */
export function reportRecovery({ reason, error }: { readonly reason: string; readonly error?: Error }) {
  const outcome = error === undefined ? "the module graph was rebuilt in place, its state kept" : `the module graph could not be rebuilt (${error.message}), so the thread keeps the modules it had`;
  emit({
    reason: DevRunIgnored.GRAPH_REBUILT,
    detail: reason,
    message: `dev: ${reason}: ${outcome}`
  });
}
