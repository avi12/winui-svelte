// The slice of the `chrome.*` API the dev contract uses, typed here because
// the package ships no `@types/chrome`. Only the shell and the runner read it.

interface ChromeEvent {
  addListener(listener: (...args: never[]) => unknown): void;
}

interface Tab {
  readonly id?: number;
}

interface ContentScriptRegistration {
  readonly id: string;
  readonly js: readonly string[];
  readonly matches: readonly string[];
  readonly runAt?: string;
  readonly allFrames?: boolean;
}

/** What `chrome.runtime.onMessage` listeners get as `sendResponse`. */
export type SendResponse = (response?: unknown) => void;

/** The members of `chrome` the dev contract reads; the shell and the runner take it as a parameter in tests. */
export interface ChromeSurface {
  readonly runtime: {
    getURL(file: string): string;
    sendMessage(message: unknown): Promise<unknown>;
    getContexts(filter: { contextTypes: readonly string[] }): Promise<readonly unknown[]>;
    readonly onMessage: {
      addListener(listener: (message: unknown, sender: unknown, sendResponse: SendResponse) => boolean | undefined): void;
    };
  };
  readonly offscreen?: {
    createDocument(options: {
      url: string;
      reasons: readonly string[];
      justification: string;
    }): Promise<void>;
  };
  readonly scripting?: {
    executeScript(options: {
      target: {
        tabId: number;
        allFrames: boolean;
      };
      files: readonly string[];
    }): Promise<unknown>;
    registerContentScripts(scripts: readonly ContentScriptRegistration[]): Promise<void>;
    unregisterContentScripts(filter: { ids: readonly string[] }): Promise<void>;
  };
  readonly tabs?: {
    query(filter: { url: readonly string[] }): Promise<readonly Tab[]>;
  };
}

declare const chrome: ChromeSurface | undefined;

/**
 * The `chrome` object of the page this runs in.
 *
 * @returns The API.
 * @throws When the code does not run in an extension context.
 */
export function chromeApi() {
  if (chrome === undefined) {
    throw new Error("the dev extension contract runs in an extension page or its service worker");
  }

  return chrome;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

/**
 * Finds a `chrome.*` member by its dotted path (`tabs.onUpdated`).
 *
 * @param options - The path below `chrome`, and the `chrome` object to read it from (this context's by default).
 * @returns The member, or `undefined` when the path does not lead anywhere.
 */
export function chromeMember({ path, root = chromeApi() }: {
  readonly path: string;
  readonly root?: unknown;
}) {
  let current: unknown = root;
  for (const key of path.split(".")) {
    if (!isRecord(current)) {
      return undefined;
    }

    current = current[key];
  }

  return current;
}

/**
 * Whether a `chrome.*` member is an event with `addListener`.
 *
 * @param value - What `chromeMember` returned.
 * @returns Whether it is an event.
 */
export function isChromeEvent(value: unknown): value is ChromeEvent {
  return typeof value === "object" && value !== null && "addListener" in value && typeof value.addListener === "function";
}
