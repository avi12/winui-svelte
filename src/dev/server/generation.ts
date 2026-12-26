import type { FromGeneration, GenerationData } from "#src/dev/kernel/protocol.js";
import { GenerationEvent } from "#src/dev/kernel/protocol.js";
import { resolveFromHeldRoots } from "./held-roots.ts";
import { watchOwnFiles } from "./self-watch.ts";
import { parentPort } from "node:worker_threads";

/**
 * One server generation: the dev server of a run, started in a thread of its
 * own by the kernel (`startServerGeneration`) and replaced by a new one when
 * its own code, its dependencies or its config changed. It loads its code
 * anew, from the folders the running threads hold svelte, vite and esm-env
 * in, serves the runners the kernel hands it, and hands the next generation
 * what it knows (`snapshot.ts`). The module is the package's export
 * `winui-svelte/dev/server-generation`.
 */
export const NEEDS_KERNEL = 1;

function heldRootsOf(snapshot: unknown) {
  const isSnapshot = typeof snapshot === "object" && snapshot !== null && "heldRoots" in snapshot;
  const roots: unknown = isSnapshot ? snapshot.heldRoots : undefined;
  if (typeof roots !== "object" || roots === null) {
    return {};
  }

  return Object.fromEntries(Object.entries(roots).filter((entry): entry is [string, string] => typeof entry[1] === "string"));
}

/**
 * Starts the generation on the thread it runs on.
 *
 * @param data - What the kernel started it with.
 * @returns Once it serves; it ends when the kernel stops it.
 */
export async function run(data: GenerationData) {
  const line = data.line ?? parentPort;
  if (line === null) {
    throw new Error("a server generation needs a line to its kernel");
  }

  function post(message: FromGeneration) {
    line?.postMessage(message);
  }

  if (data.kernelVersion < NEEDS_KERNEL) {
    post({
      kind: GenerationEvent.FAILED,
      reason: `this server needs a newer kernel (${NEEDS_KERNEL}) than the running one (${data.kernelVersion}), which waits until the app starts again`
    });
    return;
  }

  // A thread of its own loads everything anew; on the kernel's thread the hooks would reach the whole process
  const isThread = data.line === undefined;
  if (isThread) {
    resolveFromHeldRoots(heldRootsOf(data.snapshot));
  }

  const own = isThread ? watchOwnFiles({ entry: import.meta.filename }) : undefined;
  try {
    const { serve } = await import("./serving.ts");
    await serve({
      data,
      line,
      post,
      own
    });
  } catch (error) {
    post({
      kind: GenerationEvent.FAILED,
      reason: error instanceof Error ? error.stack ?? error.message : String(error)
    });
  }
}
