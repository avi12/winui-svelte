// What a trigger carried, as the COM server writes it: one line of JSON. The
// server's end is shell-server/src/server/details.rs.

import { z } from "zod";

/** The triggers whose runs carry details, by their `BackgroundTrigger` name. */
export const TriggerDetailKind = {
  PUSH_NOTIFICATION: "push-notification",
  TOAST_ACTION: "toast-action",
  TOAST_HISTORY_CHANGED: "toast-history-changed"
} as const;
/** One of `TriggerDetailKind`. */
export type TriggerDetailKind = (typeof TriggerDetailKind)[keyof typeof TriggerDetailKind];

/** What happened to the app's toasts. */
export const ToastHistoryChange = {
  CLEARED: "cleared",
  REMOVED: "removed",
  EXPIRED: "expired",
  ADDED: "added"
} as const;
/** One of `ToastHistoryChange`. */
export type ToastHistoryChange = (typeof ToastHistoryChange)[keyof typeof ToastHistoryChange];

const detailsSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal(TriggerDetailKind.PUSH_NOTIFICATION),
    content: z.string()
  }),
  z.object({
    kind: z.literal(TriggerDetailKind.TOAST_ACTION),
    argument: z.string(),
    userInput: z.record(z.string(), z.string())
  }),
  z.object({
    kind: z.literal(TriggerDetailKind.TOAST_HISTORY_CHANGED),
    change: z.enum(ToastHistoryChange)
  })
]);

/** What a push notification, a toast button or a toast history change gave the task. */
export type BackgroundTriggerDetails = z.infer<typeof detailsSchema>;

/** Reads the server's details field; a time or internet run has none. */
export function triggerDetailsOf(field: string | undefined) {
  return field === undefined ? undefined : detailsSchema.parse(JSON.parse(field));
}
