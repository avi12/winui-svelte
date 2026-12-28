import { installedOrThrow } from "#src/web-apis/events/dom-exception.js";
import type { MutationObserver } from "./mutation.ts";
import type { ObservedBox, ObservedControl, ObserverTimer } from "./geometry.ts";
import type { TreeRenderer } from "#src/renderer/tree/dom.js";

/** What the installed observers run on. */
export interface ObserversContext {
  readonly schedule: (work: () => void) => void;
  readonly hooked: Map<TreeRenderer<unknown>, () => void>;
  readonly mutationObservers: Set<MutationObserver>;
  readonly timer: ObserverTimer;
  readonly isUnobscured: (options: {
    control: ObservedControl;
    box: ObservedBox;
  }) => boolean;
  // What calls off each wait for a `delay` that is still running.
  readonly waits: Set<() => void>;
}

let context: ObserversContext | undefined;

/** Sets, or with nothing clears, what the installed observers run on. */
export function setContext(next?: ObserversContext) {
  context = next;
}

/** The installed context; throws before `installObservers()`. */
export function requireContext() {
  return installedOrThrow({
    value: context,
    subject: "the observers",
    isPlural: true,
    installer: "installObservers"
  });
}
