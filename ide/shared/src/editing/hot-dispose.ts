declare global {
  interface ImportMeta {
    /** The hot module API of a dev runtime that swaps modules in place; absent in a built extension. */
    readonly hot?: {
      dispose(callback: () => void): void;
    };
  }
}

/**
 * Runs `release` when a dev runtime replaces the module, so a version swapped out drops its caches even while
 * something still holds the old module. Does nothing where modules are not hot swapped.
 *
 * @example
 * releaseOnHotSwap({ meta: import.meta, release: () => cache.clear() });
 * @param options - The module's `import.meta` and what frees its caches.
 */
export function releaseOnHotSwap({ meta, release }: { meta: ImportMeta; release: () => void }) {
  meta.hot?.dispose(release);
}
