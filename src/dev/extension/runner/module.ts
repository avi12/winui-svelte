import { chromeApi } from "#src/dev/extension/chrome-surface.js";
import { DevExtensionMessage, FORWARDED_EVENT_PREFIX } from "#src/dev/extension/protocol.js";

// What a runner module (bundled into its own file) imports to reach the
// `chrome.*` APIs an offscreen document does not have.

function argumentsOf(event: Event) {
  return event instanceof CustomEvent && Array.isArray(event.detail) ? event.detail : [];
}

/**
 * Listens to a `chrome.*` event the shell forwards (`tabs.onUpdated`; the shell
 * lists it in `forward`). Call the returned function in the module's `stop`, so
 * the next version registers its own listener once.
 *
 * @param options - The event's path below `chrome` and the listener, which gets the event's arguments.
 * @returns A function that removes the listener.
 */
export function onExtensionEvent({ event, listener }: {
  readonly event: string;
  readonly listener: (...args: readonly unknown[]) => void;
}) {
  const name = `${FORWARDED_EVENT_PREFIX}${event}`;
  function handler(domEvent: Event) {
    listener(...argumentsOf(domEvent));
  }

  globalThis.addEventListener(name, handler);
  return () => globalThis.removeEventListener(name, handler);
}

/**
 * Calls a `chrome.*` function through the shell (`tabs.query`; the shell lists
 * it in `expose`), since an offscreen document has only `chrome.runtime`.
 *
 * @param options - The function's path below `chrome` and its arguments.
 * @returns What the function resolved to.
 * @throws With the shell's message when the call failed or is not exposed.
 */
export async function callExtensionApi({ path, args = [] }: {
  readonly path: string;
  readonly args?: readonly unknown[];
}) {
  const response: unknown = await chromeApi().runtime.sendMessage({
    type: DevExtensionMessage.CALL,
    path,
    args
  });
  const isFailure = typeof response === "object" && response !== null && "error" in response;
  if (isFailure) {
    throw new Error(String(response.error));
  }

  return typeof response === "object" && response !== null && "value" in response ? response.value : undefined;
}
