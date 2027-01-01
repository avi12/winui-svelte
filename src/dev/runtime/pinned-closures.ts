const PINNED_KEY = Symbol.for("winui-svelte:hot-swap:pinned-closures");

interface Pinning {
  depth: number;
}

function pinning() {
  const holder: { [PINNED_KEY]?: Pinning } = globalThis;
  holder[PINNED_KEY] ??= { depth: 0 };
  return holder[PINNED_KEY];
}

/**
 * Whether closures are being run on the code they were made with, which a run that stops must do: its closures
 * are not given variables the new code added, so a value the old variables hold is never read from new ones.
 */
export function isClosuresPinned() {
  return pinning().depth > 0;
}

/**
 * Runs `task` with every closure that cannot run the new code as its scope is on the code it had.
 *
 * @param task - What runs pinned.
 * @returns What `task` returns.
 */
export async function withPinnedClosures<TResult>(task: () => Promise<TResult> | TResult) {
  const state = pinning();
  state.depth += 1;
  try {
    return await task();
  } finally {
    state.depth -= 1;
  }
}
