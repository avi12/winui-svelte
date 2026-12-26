import type { GenerationData } from "#src/dev/kernel/protocol.js";
import { run as runGeneration } from "#src/dev/server/generation.js";

/** A generation that serves as the real one does when it is the first, and throws when it replaces another. */
export async function run(data: GenerationData) {
  if (data.snapshot !== undefined) {
    throw new Error("this generation cannot start");
  }

  await runGeneration(data);
}
