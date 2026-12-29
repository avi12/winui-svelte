import { HELD_LIMIT_MILLISECONDS } from "#src/dev/kernel/protocol.js";

/**
 * Says, once a wait has lasted `HELD_NOTICE_MILLISECONDS`, what the saves are
 * waiting for: a change waits for the threads and the server to agree, and
 * every save after it is held until they have.
 */
const HELD_NOTICE_MILLISECONDS = 5000;

const MILLISECONDS_PER_SECOND = 1000;

/**
 * Starts the notice of a wait, and the end of it at `HELD_LIMIT_MILLISECONDS`.
 *
 * @example
 * const stop = noticeHeld({ waitingFor: "the server's decision on change 3", onLimit: () => decision.resolve(true) });
 * await decision;
 * stop();
 * @returns Ends the wait: nothing is said after it.
 */
export function noticeHeld({ waitingFor, onLimit, limitMilliseconds = HELD_LIMIT_MILLISECONDS, write = line => process.stderr.write(line) }: {
  /** What the wait is for. */
  readonly waitingFor: string;
  /** Lets the queue go on without what was waited for. */
  readonly onLimit?: () => void;
  /** How long the wait may last; `HELD_LIMIT_MILLISECONDS` by default. */
  readonly limitMilliseconds?: number;
  readonly write?: (line: string) => void;
}) {
  const since = new Date().toISOString();
  const notice = setTimeout(() => write(`[winui] saves held: waiting for ${waitingFor} since ${since}\n`), HELD_NOTICE_MILLISECONDS);
  const limit = setTimeout(() => {
    write(`[winui] dropped the wait for ${waitingFor} (held since ${since}, over ${limitMilliseconds / MILLISECONDS_PER_SECOND} s): the saves go on without it\n`);
    onLimit?.();
  }, limitMilliseconds);
  notice.unref();
  limit.unref();
  return () => {
    clearTimeout(notice);
    clearTimeout(limit);
  };
}
