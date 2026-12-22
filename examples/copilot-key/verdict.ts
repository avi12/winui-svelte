import { Route } from "./spike-log.ts";
import type { SpikeEntry } from "./spike-log.ts";

/** What the presses showed. */
export const Verdict = {
  POSTED: "POSTED: a message hook hears the key, so the fast path needs no window procedure",
  SENT: "SENT: only a window procedure hears the key, so a message hook alone is not enough",
  BOTH: "BOTH: some presses were posted and some were sent, so the window procedure has to listen",
  LINK: "LINK ONLY: Windows opened the app's link and sent the window nothing",
  SILENT: "NOTHING: the app was chosen for the key, and neither a message nor a link arrived",
  NOT_CHOSEN: "NO ANSWER: the app was never chosen for the Copilot key, so the presses went elsewhere"
} as const;

/**
 * The answer to "does Windows post or send the Copilot key's message?".
 *
 * @param entries - What the spike saw, in order.
 * @returns The answer.
 */
export function verdictOf(entries: readonly SpikeEntry[]) {
  const routes = new Set(entries.flatMap(entry => entry.kind === "key" ? [entry.route] : []));
  const isPosted = routes.has(Route.POSTED);
  const isSent = routes.has(Route.SENT);
  if (isPosted && isSent) {
    return Verdict.BOTH;
  }

  if (isPosted) {
    return Verdict.POSTED;
  }

  if (isSent) {
    return Verdict.SENT;
  }

  const hasLink = entries.some(entry => entry.kind === "link");
  if (hasLink) {
    return Verdict.LINK;
  }

  const isChosen = entries.some(entry => entry.kind === "choice" && entry.isSpike);
  return isChosen ? Verdict.SILENT : Verdict.NOT_CHOSEN;
}
