import { isBun } from "#src/runtime/runtime-engine.js";

/**
 * The `skip` of a test that swaps a dev worker: under Bun a dev worker runs its bundle and never
 * swaps (API.md, dev workers), so the test is Node's alone.
 */
export const WORKER_SWAP_SKIP = isBun() && "under Bun a dev worker runs its bundle and never swaps";

/**
 * The `skip` of a test that re-imports a `file:` module with a new query: Bun keys its module cache
 * by path and returns the old module, while the extension runner it fakes runs in a browser.
 */
export const FILE_REIMPORT_SKIP = isBun() && "Bun returns a cached file: module whatever its query";
