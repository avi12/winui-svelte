/**
 * Throws an error from a microtask, so that it reaches the process as an
 * uncaught error instead of unwinding the caller.
 *
 * @param error - What to throw.
 */
export function rethrowLater(error: unknown) {
  queueMicrotask(() => {
    throw error;
  });
}
