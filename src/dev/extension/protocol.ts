// What the host, the service worker's shell and the runner page say to each
// other. It runs in an extension page (no Node), so it imports only types.

/** The `type` of every message of the dev contract. */
export const DevExtensionMessage = {
  /** Host to shell, shell to runner: these files changed, take them live. */
  SWAP: "winui-svelte.extension.swap",
  /** Shell to runner: a `chrome.*` event the shell was told to forward. */
  EVENT: "winui-svelte.extension.event",
  /** Runner to shell: call an exposed `chrome.*` function (an offscreen document has only `chrome.runtime`). */
  CALL: "winui-svelte.extension.call",
  /** Runner to shell: every module is running, so events can be delivered. */
  READY: "winui-svelte.extension.ready",
  /** Shell to runner: are you ready? Answered with `true` once the modules run. */
  PING: "winui-svelte.extension.ping"
} as const;
/** One of the `DevExtensionMessage` values. */
export type DevExtensionMessage = typeof DevExtensionMessage[keyof typeof DevExtensionMessage];

/** The message that asks the extension to take changed files live. */
export interface SwapMessage {
  readonly type: typeof DevExtensionMessage.SWAP;

  /** The changed or removed files, relative to the extension's root, with `/` separators. */
  readonly files: readonly string[];
}

/** What a swap did, as the extension reports it. */
export interface ExtensionSwapResult {
  /** The runner's modules that ran again, as `PageScriptResult`s (the host checks their shape). */
  readonly modules: readonly unknown[];

  /** The content scripts injected again, with the tabs each reached. */
  readonly contentScripts: readonly {
    readonly file: string;
    readonly tabs: number;
  }[];

  /** What the extension could not do, as sentences. */
  readonly problems: readonly string[];
}

/** The prefix of the event name a forwarded `chrome.*` event is re-dispatched under in the runner page. */
export const FORWARDED_EVENT_PREFIX = "winui-svelte.extension.event:";

/**
 * Whether a value is a message of the dev contract of the given type.
 *
 * @param options - Anything a `chrome.runtime.onMessage` listener received, and the type to look for.
 * @returns Whether `value` is an object with that `type`.
 */
export function isDevMessage({ value, type }: {
  readonly value: unknown;
  readonly type: DevExtensionMessage;
}) {
  return typeof value === "object" && value !== null && "type" in value && value.type === type;
}

/**
 * Whether a message is a swap request, with its file list checked.
 *
 * @param value - Anything a listener received.
 * @returns Whether it is a `SwapMessage`.
 */
export function isSwapMessage(value: unknown): value is SwapMessage {
  const isSwap = typeof value === "object" && value !== null && "type" in value && value.type === DevExtensionMessage.SWAP;
  const hasFiles = isSwap && "files" in value;
  if (!hasFiles) {
    return false;
  }

  return Array.isArray(value.files) && value.files.every(file => typeof file === "string");
}
