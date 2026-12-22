import type { AudioCategory } from "./category.ts";
import { createGraphBackend } from "./graph-backend.ts";
import { sessionOptionsSchema } from "./options.ts";
import { sessionOf } from "./session.ts";

/** What `createAudioSession` takes. */
export interface AudioSessionOptions {
  /** What the audio is for; `communications` by default, which turns echo cancellation on. */
  readonly category?: AudioCategory;

  /** A quantum to ask Windows for; the lowest latency the device has when left out. */
  readonly samplesPerQuantum?: number;
}

/**
 * Builds and starts the audio graph a microphone and a speaker stream share;
 * one graph for both is what turns Windows' echo cancellation on.
 *
 * @param options - The category and the quantum.
 * @returns The session; close it when done, which closes its streams.
 * @throws {AudioDeviceError} when Windows builds no graph or has no speakers.
 */
export async function createAudioSession(options: AudioSessionOptions = {}) {
  const { category, samplesPerQuantum } = sessionOptionsSchema.parse(options);
  const backend = await createGraphBackend({
    category,
    samplesPerQuantum
  });
  return sessionOf(backend);
}
