import { AudioCategory } from "./category.ts";
import { z } from "zod";

// The options an app passes in, checked once at the edge: a rate, a length of
// time or a device id that came from settings or a message is loose data

const positiveInteger = z.number().int().positive();
const positive = z.number().positive();

/** The microphone stream's options, checked. */
export const microphoneOptionsSchema = z.object({
  deviceId: z.string().min(1).optional(),
  sampleRate: positiveInteger.default(16_000),
  chunkMilliseconds: positive.default(40),
  pollMilliseconds: positive.default(10),
  maxQueuedChunks: positiveInteger.default(25)
});

/** The speaker stream's options, checked. */
export const speakerOptionsSchema = z.object({
  sampleRate: positiveInteger.default(24_000),
  leadMilliseconds: positive.default(80),
  maxQueuedMilliseconds: positive.default(30_000),
  pollMilliseconds: positive.default(10)
});

/** The session's options, checked. */
export const sessionOptionsSchema = z.object({
  category: z.enum(AudioCategory).default(AudioCategory.COMMUNICATIONS),
  samplesPerQuantum: positiveInteger.optional()
});
