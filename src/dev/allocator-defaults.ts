// The dev server's bundler (rolldown) ships mimalloc, which reads these when it loads. Measured on a 1,440 module window
// (40 edits, then idle): freed pages go back to the system at once, about 25 MB less private memory at idle and a
// faster start. The other mimalloc and V8 settings tried were within noise or slowed the start, and are not set.
const ALLOCATOR_DEFAULTS = {
  MIMALLOC_PURGE_DELAY: "0"
} as const;

/**
 * Sets the dev server's allocator defaults in an environment, each only where the app has not chosen its own value.
 * It must run before Vite is imported, since the allocator reads them as the bundler loads.
 *
 * @example
 * applyAllocatorDefaults(process.env);
 * @param environment - The environment to complete, normally `process.env`.
 */
export function applyAllocatorDefaults(environment: Record<string, string | undefined>) {
  for (const [name, value] of Object.entries(ALLOCATOR_DEFAULTS)) {
    environment[name] ??= value;
  }
}
