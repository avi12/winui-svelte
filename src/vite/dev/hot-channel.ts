import type { HotChannelClient } from "vite";
import { z } from "zod";

// What a runner sends: its module fetches (Vite's invoke, whose arguments
// may be undefined: a structured clone keeps that, JSON would not) and its log
// lines. This is Vite's own protocol over a port, not the wire's JSON.
const fetchOptionsSchema = z.object({
  cached: z.boolean().optional(),
  startOffset: z.number().optional(),
  isRevalidation: z.boolean().optional()
});
const invokeSchema = z.object({
  id: z.string(),
  name: z.string(),
  data: z.array(z.union([z.string(), z.undefined(), fetchOptionsSchema]))
});
const customPayloadSchema = z.object({
  type: z.literal("custom"),
  event: z.string(),
  data: z.union([z.string(), invokeSchema])
});

type RunnerData = z.infer<typeof customPayloadSchema>["data"];
type Listener = (data: RunnerData, client: HotChannelClient) => void;

/**
 * The listeners a hot channel keeps for what its runners send: the one place
 * the window's channel and the workers' channel read a runner's message.
 */
export function runnerListeners() {
  const listeners = new Map<string, Set<Listener>>();
  return {
    receive({ message, client }: {
      readonly message: unknown;
      readonly client: HotChannelClient;
    }) {
      const payload = customPayloadSchema.safeParse(message);
      if (!payload.success) {
        return;
      }

      for (const listener of listeners.get(payload.data.event) ?? []) {
        listener(payload.data.data, client);
      }
    },
    on(event: string, listener: Listener) {
      const forEvent = listeners.get(event) ?? new Set();
      forEvent.add(listener);
      listeners.set(event, forEvent);
    },
    off(event: string, listener: Listener) {
      listeners.get(event)?.delete(listener);
    }
  };
}
