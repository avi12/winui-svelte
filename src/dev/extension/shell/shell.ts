import { createRunnerGate } from "#src/dev/extension/shell/gate.js";
import type { SendResponse } from "#src/dev/extension/chrome-surface.js";
import { chromeApi, chromeMember, isChromeEvent } from "#src/dev/extension/chrome-surface.js";
import type { ExtensionSwapResult } from "#src/dev/extension/protocol.js";
import { DevExtensionMessage, isDevMessage, isSwapMessage } from "#src/dev/extension/protocol.js";

// The service worker's side: a thin, stable shell. MV3 forbids replacing a
// service worker's code without a reload, so this file holds no logic of the
// extension; it keeps the runner page alive, forwards what only the worker can
// receive, and injects content scripts again on a swap.

const CONTENT_SCRIPT_PREFIX = "winui-svelte-dev:";

/** A content script the shell registers and injects again on a swap. */
export interface ShellContentScript {
  /** The script's file, relative to the extension's root; it declares itself with `definePageScript`. */
  readonly file: string;

  /** Where it runs (match patterns). */
  readonly matches: readonly string[];
}

/** What `defineExtensionShell` takes. */
export interface ExtensionShellOptions {
  /** The runner's page (`runner.html`), which loads `runExtensionModules`. */
  readonly runnerPage: string;

  /** What `chrome.offscreen.createDocument` is told it is for; `WORKERS` by default. */
  readonly reasons?: readonly string[];

  /** Paths below `chrome` of the events to forward to the runner (`tabs.onUpdated`). */
  readonly forward?: readonly string[];

  /** Paths below `chrome` of the functions the runner may call (`tabs.query`). */
  readonly expose?: readonly string[];

  /**
   * Content scripts to run through the shell instead of the manifest: Chrome
   * reads a manifest-declared content script file only when the extension
   * loads, so one declared there cannot swap.
   */
  readonly contentScripts?: readonly ShellContentScript[];
}

/** What the shell hands the service worker. */
export interface ExtensionShell {
  /**
   * Handles a message the host sent over its link (a swap request).
   *
   * @param message - What the link delivered.
   * @returns What the swap did, or `undefined` for a message that is not a swap.
   */
  handleHostMessage(message: unknown): Promise<ExtensionSwapResult | undefined>;
}

const defaultReasons = ["WORKERS"] as const;

function scriptId(file: string) {
  return `${CONTENT_SCRIPT_PREFIX}${file}`;
}

async function registerScript(script: ShellContentScript) {
  const { scripting } = chromeApi();
  await scripting?.unregisterContentScripts({ ids: [scriptId(script.file)] }).catch(() => undefined);
  await scripting?.registerContentScripts([
    {
      id: scriptId(script.file),
      js: [script.file],
      matches: script.matches,
      allFrames: true
    }
  ]);
}

async function injectIntoTabs(script: ShellContentScript) {
  const { scripting, tabs } = chromeApi();
  const found = await tabs?.query({ url: script.matches }) ?? [];
  let reached = 0;
  for (const tab of found) {
    if (tab.id === undefined) {
      continue;
    }

    await scripting?.executeScript({
      target: {
        tabId: tab.id,
        allFrames: true
      },
      files: [script.file]
    });
    reached += 1;
  }

  return reached;
}

function modulesOf(response: unknown) {
  const hasModules = typeof response === "object" && response !== null && "modules" in response;
  if (!hasModules) {
    return undefined;
  }

  const modules: unknown = response.modules;
  return Array.isArray(modules) ? modules : undefined;
}

async function callExposed({ root, expose, path, args }: {
  readonly root: unknown;
  readonly expose: ReadonlySet<string>;
  readonly path: string;
  readonly args: readonly unknown[];
}) {
  if (!expose.has(path)) {
    return { error: `chrome.${path} is not in the shell's expose list` };
  }

  const owner = chromeMember({
    path: path.split(".").slice(0, -1).join("."),
    root
  });
  const member = chromeMember({
    path,
    root
  });
  if (typeof member !== "function" || typeof owner !== "object" || owner === null) {
    return { error: `chrome.${path} is not a function` };
  }

  try {
    return { value: await member.apply(owner, args) };
  } catch (error) {
    return { error: error instanceof Error ? error.message : String(error) };
  }
}

/**
 * Sets up the service worker's shell; call it once at the top level of the
 * service worker (listeners must be registered while the worker starts). It
 * creates the runner's offscreen document when there is none, forwards the
 * listed events, answers the runner's calls to the listed functions, registers
 * the content scripts it was given, and on a swap relays it to the runner and
 * injects the changed content scripts again without a page reload.
 *
 * ```ts
 * const shell = defineExtensionShell({ runnerPage: "runner.html", forward: ["tabs.onUpdated"] });
 * // the app's link to the host calls shell.handleHostMessage(message)
 * ```
 *
 * @param options - The runner page and what to forward, expose and register.
 * @returns The shell, whose `handleHostMessage` takes the host's messages.
 */
export function defineExtensionShell({ runnerPage, reasons = defaultReasons, forward = [], expose = [], contentScripts = [] }: ExtensionShellOptions) {
  const chromeRoot = chromeApi();
  const exposed = new Set(expose);

  const gate = createRunnerGate({
    chromeRoot,
    runnerPage,
    reasons
  });
  // Events go to the runner one at a time, in the order they came
  let delivery = Promise.resolve();

  for (const path of forward) {
    const event = chromeMember({
      path,
      root: chromeRoot
    });
    if (isChromeEvent(event)) {
      event.addListener((...args: never[]) => {
        delivery = delivery.then(async () => {
          await gate.whenReady();
          await chromeRoot.runtime.sendMessage({
            type: DevExtensionMessage.EVENT,
            event: path,
            args
          });
        }).catch((error: unknown) => console.warn(`extension shell: could not forward ${path}`, error));
      });
    }
  }

  chromeRoot.runtime.onMessage.addListener((message, _sender, sendResponse: SendResponse) => {
    const isReady = isDevMessage({
      value: message,
      type: DevExtensionMessage.READY
    });
    if (isReady) {
      gate.markReady();
      return undefined;
    }

    const isCall = isDevMessage({
      value: message,
      type: DevExtensionMessage.CALL
    });
    if (!isCall || typeof message !== "object" || message === null || !("path" in message) || !("args" in message) || !Array.isArray(message.args)) {
      return undefined;
    }

    void callExposed({
      root: chromeRoot,
      expose: exposed,
      path: String(message.path),
      args: message.args
    }).then(sendResponse);
    return true;
  });
  void gate.whenReady();
  void Promise.all(contentScripts.map(registerScript));

  return {
    async handleHostMessage(message) {
      if (!isSwapMessage(message)) {
        return undefined;
      }

      const isCreated = await gate.ensureRunner();
      await gate.whenReady();
      // A runner created just now loaded the newest files itself
      const relayed: unknown = isCreated ? undefined : await chromeRoot.runtime.sendMessage(message);
      const modules = modulesOf(relayed);
      const changed = contentScripts.filter(script => message.files.includes(script.file));
      const reached: ExtensionSwapResult["contentScripts"][number][] = [];
      for (const script of changed) {
        await registerScript(script);
        reached.push({
          file: script.file,
          tabs: await injectIntoTabs(script)
        });
      }

      return {
        modules: modules ?? [],
        contentScripts: reached,
        problems: modules === undefined && !isCreated ? ["the runner page did not answer the swap"] : []
      } satisfies ExtensionSwapResult;
    }
  } satisfies ExtensionShell;
}
