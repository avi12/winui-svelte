import type { GenerationData } from "#src/dev/kernel/protocol.js";
import { GenerationEvent } from "#src/dev/kernel/protocol.js";
import { run as runGeneration } from "#src/dev/server/generation.js";
import { parentPort } from "node:worker_threads";

const READY_DELAY_MILLISECONDS = 1500;

/** A generation that serves as the real one does, and says so long after it told what the dev run publishes. */
export async function run(data: GenerationData) {
  const post = parentPort?.postMessage.bind(parentPort);
  if (parentPort !== null && post !== undefined) {
    parentPort.postMessage = (message: { readonly kind: string }) => {
      const isReady = message.kind === GenerationEvent.READY;
      if (isReady) {
        setTimeout(() => post(message), READY_DELAY_MILLISECONDS);
        return;
      }

      post(message);
    };
  }

  await runGeneration(data);
}
