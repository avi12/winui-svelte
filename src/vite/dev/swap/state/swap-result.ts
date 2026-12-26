import { LiveEvent } from "#src/vite/dev/live/events.js";
import { z } from "zod";

/** What a change cannot swap live, so it waits for the user to reload the app. */
export const SwapRestartReason = {
  NATIVE_ADDON: "native-addon",
  DEPENDENCY: "dependency",
  HOST_SCHEMA: "host-schema",
  RESOURCE_SOURCE: "resource-source",
  UNTRACKED_XAML: "untracked-xaml"
} as const;
/** One of the `SwapRestartReason` values. */
export type SwapRestartReason = typeof SwapRestartReason[keyof typeof SwapRestartReason];

/** The kinds a swap ends in. */
export const SwapResultKind = {
  APPLIED: "applied",
  RESET: "reset",
  RESTART: "restart",
  FAILED: "failed"
} as const;
/** The event the window thread reports each swap's result under, to the dev server. */
export const SWAP_RESULT_EVENT = LiveEvent.SWAP_RESULT;

const swapResultSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal(SwapResultKind.APPLIED) }),
  z.object({ kind: z.literal(SwapResultKind.RESET) }),
  z.object({
    kind: z.literal(SwapResultKind.RESTART),
    reason: z.enum(SwapRestartReason)
  }),
  z.object({
    kind: z.literal(SwapResultKind.FAILED),
    reason: z.string()
  })
]);

/**
 * How a swap ended: the new code is live (`applied`), a module evaluated again
 * in place (`reset`), it needs the app reloaded for a reason (`restart`), or
 * it could not apply and the old code stays live (`failed`).
 */
export type SwapResult = z.infer<typeof swapResultSchema>;

/** Reads a result the window thread sent as JSON; `undefined` for anything else. */
export function parseSwapResult(data: unknown) {
  if (typeof data !== "string") {
    return undefined;
  }

  try {
    const parsed = swapResultSchema.safeParse(JSON.parse(data));
    return parsed.success ? parsed.data : undefined;
  } catch {
    return undefined;
  }
}
