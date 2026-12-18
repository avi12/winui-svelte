import { devEntrySource, devExtensionDirectories, devPageScriptFile } from "#src/dev/workers/dev-entries.js";
import { commitSwap, formatSwapReport, rollBackSwap } from "#src/dev/runtime/swap-report.js";
import type { WebView2Like } from "#src/messaging/web-view2/core.js";
import { addDocumentCreatedScript, executeScript } from "#src/messaging/web-view2/core.js";
import { watch } from "node:fs";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import type { PageScriptResult } from "./protocol.ts";
import { PAGE_SCRIPTS_KEY, PageScriptOutcome } from "./protocol.ts";

const QUIET_MILLISECONDS = 100;

const resultSchema = z.object({
  name: z.string(),
  outcome: z.enum(PageScriptOutcome),
  rebuilt: z.array(z.string()),
  error: z.string().optional()
}).nullable();

/** What `attachPageScript` takes. */
export interface AttachPageScriptOptions {
  /** The WebView2 control whose documents run the script. */
  readonly webView: WebView2Like;

  /** The name declared in `dev.pageScripts` of `winui.config.ts`. */
  readonly name: string;

  /** The script a build ships (a classic script, such as an IIFE bundle); a dev run runs the declared file instead. */
  readonly code: string;

  /** Where a dev run prints its line; this process's stderr by default. */
  readonly log?: (line: string) => void;
}

/** A page script attached to a control. */
export interface PageScriptHandle {
  /** Stops watching and removes the script from the documents to come; the live document keeps what runs. */
  close(): void;
}

function runnerOf({ name, code }: {
  readonly name: string;
  readonly code: string;
}) {
  const slot = `globalThis[Symbol.for(${JSON.stringify(PAGE_SCRIPTS_KEY)})]`;
  return `(() => { ${slot}?.results.delete(${JSON.stringify(name)}); try { (0, eval)(${JSON.stringify(code)}); return null; } catch (error) { return String(error && error.stack || error); } })()`;
}

function resultReaderOf(name: string) {
  return `globalThis[Symbol.for(${JSON.stringify(PAGE_SCRIPTS_KEY)})]?.results.get(${JSON.stringify(name)}) ?? null`;
}

async function runInPage({ webView, name, code }: {
  readonly webView: WebView2Like;
  readonly name: string;
  readonly code: string;
}) {
  const failure = await executeScript({
    control: webView,
    code: runnerOf({
      name,
      code
    })
  });
  const reported = resultSchema.parse(
                     await executeScript({
    control: webView,
    code: resultReaderOf(name)
  })
                   );
  if (typeof failure === "string") {
    return {
      name,
      outcome: PageScriptOutcome.ROLLED_BACK,
      rebuilt: [],
      error: failure
    };
  }

  return reported === null ? {
    name,
    outcome: PageScriptOutcome.STARTED,
    rebuilt: []
  } : {
    name: reported.name,
    outcome: reported.outcome,
    rebuilt: reported.rebuilt,
    ...reported.error !== undefined && {
       error: reported.error 
    }
  };
}

function report({ result, file, log }: {
  readonly result: PageScriptResult;
  readonly file: string;
  readonly log: (line: string) => void;
}) {
  if (result.outcome === PageScriptOutcome.STARTED) {
    return;
  }

  if (result.outcome === PageScriptOutcome.ROLLED_BACK) {
    const error = new Error(`page script ${result.name}: ${result.error ?? "it threw"}`);
    rollBackSwap({
      modules: [file],
      error
    });
    log(`${error.message}\nthe swap was not applied; the page goes on with the version it had`);
    return;
  }

  log(
    formatSwapReport(
        commitSwap({
    modules: [file],
    pageScripts: [result]
  })
      )
  );
}

async function readScript(file: string) {
  return readFile(file, "utf8").catch(() => "");
}

// Watches the declared file and swaps the page script on each quiet change.
function watchScript({ webView, name, file, initial, log }: {
  readonly webView: WebView2Like;
  readonly name: string;
  readonly file: string;
  readonly initial: {
     code: string;
     removeScript: () => void 
  };
  readonly log: (line: string) => void;
}) {
  let { code: current, removeScript } = initial;
  let queue = Promise.resolve();
  let timer: ReturnType<typeof setTimeout> | undefined;

  async function apply() {
    const next = await readScript(file);
    const isUnchanged = next === current || next === "";
    if (isUnchanged) {
      return;
    }

    current = next;
    const removeNext = await addDocumentCreatedScript({
      control: webView,
      code: next
    });
    removeScript();
    removeScript = removeNext;
    report({
      result: await runInPage({
        webView,
        name,
        code: next
      }),
      file,
      log
    });
  }

  const watcher = watch(path.dirname(file), (_, changed) => {
    const isDeclared = changed === path.basename(file);
    if (!isDeclared) {
      return;
    }

    clearTimeout(timer);
    timer = setTimeout(() => {
      queue = queue.then(apply).catch((error: unknown) => {
        log(`page script ${name}: ${error instanceof Error ? error.message : String(error)}`);
      });
    }, QUIET_MILLISECONDS);
  });
  // The loop ends when its work does, never kept up by a watcher
  watcher.unref();
  return () => {
    clearTimeout(timer);
    watcher.close();
    removeScript();
  };
}

/**
 * Runs a page script in a WebView2 control: in a build, the `code` the app
 * ships, for every document the control loads and for the one it shows now; in
 * a dev run (the script is declared in `dev.pageScripts` of `winui.config.ts`),
 * the declared built file, which is watched. A saved change injects the new
 * file for the documents to come and runs it in the live document, where
 * `definePageScript` (`winui-svelte/dev/page`) hands the parts of the earlier
 * version over, rebuilds a part that fails its guard, and undoes a version that
 * throws. The outcome goes to the dev log and the swap report
 * (`onDevSwap`, `onDevSwapRolledBack`); the page is never reloaded.
 *
 * The watcher is a Node file watcher: call this where the loop delivers its events.
 *
 * @param options - The control, the script's name, the shipped code and where to log.
 * @returns A handle that stops it.
 */
export async function attachPageScript({
 webView, name, code, log = line => process.stderr.write(
                                                                              `${line}
`
                                                                            ) 
}: AttachPageScriptOptions) {
  const file = devPageScriptFile({ name });
  const declared = file === undefined ? "" : await readScript(file);
  const initial = declared === "" ? code : declared;
  const removeScript = await addDocumentCreatedScript({
    control: webView,
    code: initial
  });
  await runInPage({
    webView,
    name,
    code: initial
  });
  const stop = file === undefined ? removeScript : watchScript({
    webView,
    name,
    file,
    initial: {
      code: initial,
      removeScript
    },
    log
  });
  return { close: stop } satisfies PageScriptHandle;
}

/**
 * What a dev run declares: the built file of a page script by name
 * (`dev.pageScripts`), the source of an entry by name (`build.entries`) and
 * the extension's folders (`dev.extension`, `{ buildDir, installDir }`);
 * `undefined` outside a dev run or for what the app did not declare.
 */
export const devParts = {
  pageScript: (name: string) => devPageScriptFile({ name }),
  entry: (name: string) => devEntrySource({ name }),
  extension: () => devExtensionDirectories()
};
