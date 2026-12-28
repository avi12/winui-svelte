/**
 * Says, once a wait has lasted `HELD_NOTICE_MILLISECONDS`, what the saves are
 * waiting for: a change waits for the threads and the server to agree, and
 * every save after it is held until they have.
 */
const HELD_NOTICE_MILLISECONDS = 5000;

/**
 * Starts the notice of a wait.
 *
 * @example
 * const stop = noticeHeld({ waitingFor: "the server's decision on change 3" });
 * await decision;
 * stop();
 * @returns Ends the wait: nothing is said after it.
 */
export function noticeHeld({ waitingFor, write = line => process.stderr.write(line) }: {
  /** What the wait is for. */
  readonly waitingFor: string;
  readonly write?: (line: string) => void;
}) {
  const since = new Date().toISOString();
  const timer = setTimeout(() => write(`[winui] saves held: waiting for ${waitingFor} since ${since}\n`), HELD_NOTICE_MILLISECONDS);
  timer.unref();
  return () => clearTimeout(timer);
}
