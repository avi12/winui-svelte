import { LiveEvent } from "#src/vite/dev/live/events.js";
import { z } from "zod";

/**
 * What the server and the threads say to each other while a change of the
 * package is taken by all of them or by none: the server's revalidation
 * names a transaction, each thread answers how its part ended, and the server
 * decides. The data of a custom event is a string.
 */
const startSchema = z.object({ transaction: z.number() });
const resultSchema = z.object({
  transaction: z.number(),
  isApplied: z.boolean(),
  reason: z.string().optional()
});
const finishSchema = z.object({
  transaction: z.number(),
  isCommitted: z.boolean()
});

/** How a thread's part of a change ended. */
export type InstallResult = z.infer<typeof resultSchema>;

function parsed<T>({ schema, data }: {
  schema: z.ZodType<T>;
  data: unknown;
}) {
  try {
    const result = schema.safeParse(typeof data === "string" ? JSON.parse(data) : undefined);
    return result.success ? result.data : undefined;
  } catch {
    return undefined;
  }
}

/** The revalidation of a transaction; a thread that does not know of transactions revalidates on its own. */
export function startMessage(transaction: number) {
  return {
    type: "custom",
    event: LiveEvent.REVALIDATE,
    data: JSON.stringify({ transaction } satisfies z.infer<typeof startSchema>)
  } as const;
}

/** The transaction a revalidation names, if it names one. */
export function transactionOf(data: unknown) {
  return parsed({
    schema: startSchema,
    data
  })?.transaction;
}

/** What a thread sends when its part ended. */
export function resultMessage(result: InstallResult) {
  return {
    type: "custom",
    event: LiveEvent.INSTALL_RESULT,
    data: JSON.stringify(result)
  } as const;
}

/** The result a message carries. */
export function resultOf(data: unknown) {
  return parsed({
    schema: resultSchema,
    data
  });
}

/** What the server sends once every thread answered. */
export function finishMessage(finish: z.infer<typeof finishSchema>) {
  return {
    type: "custom",
    event: LiveEvent.INSTALL_FINISH,
    data: JSON.stringify(finish)
  } as const;
}

/** The decision a message carries. */
export function finishOf(data: unknown) {
  return parsed({
    schema: finishSchema,
    data
  });
}
