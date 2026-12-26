/**
 * Starts the server again for an install, once: a package manager changes the
 * packages, then the lockfile and the manifest, and each is noticed on its
 * own. What is noticed while the install is waited for is the same install,
 * and no change reaches a thread until the server answers from all of it.
 */
export function createInstallGate({ hold, settle, restart, signal }: {
  /** Holds every change back until the returned function is called. */
  readonly hold: () => () => void;
  /** Resolves once the install is whole. */
  readonly settle: () => Promise<unknown>;
  readonly restart: () => Promise<void>;
  /** Aborted once the server closes, which then never starts again. */
  readonly signal?: AbortSignal;
}) {
  let waiting: Promise<void> | undefined;

  async function take() {
    const release = hold();
    try {
      await settle();
      // What is noticed from here on may be after what the new server reads
      waiting = undefined;

      if (signal?.aborted !== true) {
        await restart();
      }
    } finally {
      waiting = undefined;
      release();
    }
  }

  return () => {
    waiting ??= take();
    return waiting;
  };
}
