import type { GenerationData } from "#src/dev/kernel/protocol.js";
import { run as runGeneration } from "#src/dev/server/generation.js";
import { existsSync, rmSync } from "node:fs";
import path from "node:path";

const DEATH_DELAY_MILLISECONDS = 200;

/** A generation that serves as the real one does, then throws once it is ready when the app folder holds a `die` file (which it removes first). */
export async function run(data: GenerationData) {
  await runGeneration(data);
  const marker = path.join(data.root, "die");
  if (!existsSync(marker)) {
    return;
  }

  rmSync(marker);
  setTimeout(() => {
    throw new Error("this generation dies once it serves");
  }, DEATH_DELAY_MILLISECONDS);
}
