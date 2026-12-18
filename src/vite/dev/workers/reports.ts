import { z } from "zod";
import { WorkerEvent } from "./link.ts";

const keptSchema = z.object({
  name: z.string(),
  isRecreated: z.boolean()
});
const unswappableSchema = z.object({
  subject: z.string(),
  reason: z.string()
});
const siteSchema = z.object({
  site: z.string(),
  closures: z.number()
});
const closuresSchema = z.object({
  repointed: z.number(),
  total: z.number(),
  sites: z.array(siteSchema)
});
const swappedSchema = z.object({
  modules: z.array(z.string()),
  kept: z.array(keptSchema),
  unswappable: z.array(unswappableSchema),
  closures: closuresSchema.optional()
});
const rolledBackSchema = z.object({
  modules: z.array(z.string()),
  message: z.string()
});
const reportSchema = z.discriminatedUnion("event", [
  z.object({
    event: z.literal(WorkerEvent.SWAPPED),
    data: z.string().transform(text => swappedSchema.parse(JSON.parse(text)))
  }),
  z.object({
    event: z.literal(WorkerEvent.ROLLED_BACK),
    data: z.string().transform(text => rolledBackSchema.parse(JSON.parse(text)))
  })
]);

/** A swap that applied in a dev worker. */
export type WorkerSwapped = z.infer<typeof swappedSchema>;

/** A swap that did not apply in a dev worker: the old code stays live. */
export type WorkerRolledBack = z.infer<typeof rolledBackSchema>;

/** The message a dev worker sends its owner for a swap that applied. */
export function swappedMessage(report: WorkerSwapped) {
  return {
    type: "custom",
    event: WorkerEvent.SWAPPED,
    data: JSON.stringify(report)
  };
}

/** The message a dev worker sends its owner for a swap that was rolled back. */
export function rolledBackMessage(report: WorkerRolledBack) {
  return {
    type: "custom",
    event: WorkerEvent.ROLLED_BACK,
    data: JSON.stringify(report)
  };
}

/**
 * Reads what a dev worker sent as a swap report.
 *
 * @param message - Any message of the line.
 * @returns The report, or `undefined` for a message of Vite's own protocol.
 */
export function parseWorkerReport(message: unknown) {
  const parsed = reportSchema.safeParse(message);
  return parsed.success ? parsed.data : undefined;
}
