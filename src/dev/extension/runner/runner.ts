import { readPageScriptResult } from "#src/dev/page-scripts/page.js";
import type { PageScriptResult } from "#src/dev/page-scripts/protocol.js";
import { PageScriptOutcome } from "#src/dev/page-scripts/protocol.js";
import { chromeApi } from "#src/dev/extension/chrome-surface.js";
import type { ExtensionSwapResult } from "#src/dev/extension/protocol.js";
import { DevExtensionMessage, FORWARDED_EVENT_PREFIX, isDevMessage, isSwapMessage } from "#src/dev/extension/protocol.js";

// The extension's logic runs in an extension page (an offscreen document),
// where a module can be imported again by URL; a service worker cannot do
// that (no dynamic import()). Each module declares itself with
// `definePageScript` from `winui-svelte/dev/page`, which hands its parts to the
// next version, so this file only loads and reports.

/** A module the runner loads. */
export interface RunnerModule {
  /** The name the module passes to `definePageScript`. */
  readonly name: string;

  /** The module's file, relative to the extension's root, as one bundled ES module (`logic.js`). */
  readonly file: string;
}

/** What `runExtensionModules` takes. */
export interface RunExtensionModulesOptions {
  readonly modules: readonly RunnerModule[];
}

function failureOf({ name, error }: { readonly name: string; readonly error: unknown }) {
  return {
    name,
    outcome: PageScriptOutcome.ROLLED_BACK,
    rebuilt: [],
    error: error instanceof Error ? error.message : String(error)
  } satisfies PageScriptResult;
}

async function load({ module, generation }: { readonly module: RunnerModule; readonly generation: number }) {
  // A new query makes the browser fetch the file from disk and evaluate it again
  const url = `${chromeApi().runtime.getURL(module.file)}?winui=${generation}`;
  try {
    await import(url);
  } catch (error) {
    return failureOf({
      name: module.name,
      error
    });
  }

  return readPageScriptResult(module.name) ?? failureOf({
    name: module.name,
    error: new Error(`${module.file} did not call definePageScript({ name: "${module.name}" })`)
  });
}

/**
 * Runs the extension's logic modules in this extension page and keeps them
 * swappable: it imports each module, and when the shell relays a swap message
 * it imports again the modules whose file changed (the earlier version's
 * `dispose()` hands its parts over, a version that throws is undone). It also
 * re-dispatches the `chrome.*` events the shell forwards, for `onExtensionEvent`.
 * Call it once, from the page's own script.
 *
 * ```ts
 * runExtensionModules({ modules: [{ name: "logic", file: "logic.js" }] });
 * ```
 *
 * @param options - The modules to run.
 * @returns The first load, settled once every module ran.
 */
export async function runExtensionModules({ modules }: RunExtensionModulesOptions) {
  let generation = 0;
  let queue = Promise.resolve();
  let isReady = false;

  async function swap(files: readonly string[]) {
    generation += 1;
    const changed = modules.filter(module => files.includes(module.file));
    const results = await Promise.all(
                            changed.map(module => load({
      module,
      generation
    }))
                          );
    return {
      modules: results,
      contentScripts: [],
      problems: results.flatMap(result => result.error === undefined ? [] : [`${result.name}: ${result.error}`])
    } satisfies ExtensionSwapResult;
  }

  chromeApi().runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (isSwapMessage(message)) {
      queue = queue.then(() => swap(message.files)).then(sendResponse);
      return true;
    }

    const isPing = isDevMessage({
      value: message,
      type: DevExtensionMessage.PING
    });
    if (isPing) {
      sendResponse(isReady);
      return undefined;
    }

    const isEvent = isDevMessage({
      value: message,
      type: DevExtensionMessage.EVENT
    });
    if (isEvent && typeof message === "object" && message !== null && "event" in message && "args" in message) {
      globalThis.dispatchEvent(new CustomEvent(`${FORWARDED_EVENT_PREFIX}${String(message.event)}`, { detail: message.args }));
    }

    return undefined;
  });
  await Promise.all(
          modules.map(module => load({
    module,
    generation
  }))
        );
  isReady = true;
  // Nobody listening yet is fine: the shell asks with a ping too
  await chromeApi().runtime.sendMessage({ type: DevExtensionMessage.READY }).catch(() => undefined);
}
