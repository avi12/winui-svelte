import { errorOf } from "#src/vite/compile/diagnostics.js";
import { HOT_UPDATE_FAILED } from "#src/vite/runtime/runtime-patch.js";
import type { SwappingModuleRunner } from "#src/vite/hot-swap/swapping-runner.js";
import { commitSwap, formatSwapReport, rollBackSwap } from "#src/dev/runtime/swap-report.js";
import { reportRecovery, reportSwapFailure } from "#src/dev/attach/dev-log.js";
import type { MessagePort } from "node:worker_threads";
import type { HotPayload } from "vite";
import { LiveEvent } from "./live/events.ts";
import { installLiveNode } from "./live/node.ts";
import { createSwapCollector } from "./swap/collector.ts";
import { createSwapRunner, swapLog } from "./swap/hmr-hooks.ts";
import { duplicateModules, isPackageCode, isRuntimeFile } from "./swap/recovery.ts";
import type { RunnerLine } from "./swap/hmr-hooks.ts";
import type { SwapResult } from "./swap/state/swap-result.ts";
import { SWAP_RESULT_EVENT, SwapResultKind } from "./swap/state/swap-result.ts";
import { lazy } from "./swap/timing/lazy.ts";

/**
 * The window thread's side of `server.ts`: a module runner that loads the
 * window's modules from the dev server and applies its hot updates.
 *
 * The server's replies and hot updates arrive as 'message' events on the
 * port, which the window's loop (`runWindow`) delivers between WinUI's
 * messages, so nothing has to poll for them.
 *
 * No update is dropped and the window's entry never runs again: a module the
 * hot swap rewrote (`hot-swap/plugin.ts`) takes its own updates, and a change
 * no module accepts (Vite's full reload) re-imports the changed file in place.
 * After each applied update the runner sends `winui:swapped` to the app's
 * `import.meta.hot.on` listeners.
 */
export interface WindowModuleRunner {
  readonly runner: SwappingModuleRunner;
  /** Fetches every loaded module again and swaps those that differ. */
  revalidate(): Promise<void>;
}

/** What `winui:swapped` carries: the files that evaluated again, as absolute paths. */
export interface SwappedEvent {
  files: string[];
}

/**
 * The event HMR's lines are sent under, for the server to print: this
 * worker's own stderr is written through the main thread, which may be busy
 * or gone when the window closes, so the lines go to the server to print.
 * (Nor do they go to stdout, which is often the host's channel, as Edge+'s
 * core reads it line by line.)
 */
export const LOG_EVENT = "winui:log";

/**
 * The custom HMR event sent after each applied update, with the files that
 * evaluated again (`SwappedEvent`): an app's composition root listens with
 * `import.meta.hot.on("winui:swapped", ...)` to rebuild the objects whose
 * closures still hold the older code.
 */
export const SWAPPED_EVENT = "winui:swapped";

declare module "vite/types/customEvent.d.ts" {
  interface CustomEventMap {
    [SWAPPED_EVENT]: SwappedEvent;
  }
}

const FULL_RELOAD = "full-reload";

function isHotPayload(value: unknown): value is HotPayload {
  return typeof value === "object" && value !== null && "type" in value;
}

function posixPath(file: string) {
  return file.replaceAll("\\", "/");
}

/** The line to the dev server over a port it holds the other end of. */
export function portLine(port: MessagePort) {
  return {
    send(payload) {
      port.postMessage(payload);
    },
    listen: handler => port.on("message", handler)
  } satisfies RunnerLine;
}

/** What `createLineModuleRunner` takes. */
export interface LineModuleRunnerOptions {
  /** The line to the server: a port (`portLine`), or what stands in for one (a runner-format build). */
  readonly line: RunnerLine;
  /** Where an external module loads from, by the URL the server gave. */
  readonly mapExternal?: ((url: string) => string) | undefined;
}

/** Creates the module runner for the window thread, over the port the dev server holds the other end of. */
export function createWindowModuleRunner(port: MessagePort) {
  return createLineModuleRunner({ line: portLine(port) });
}

/** `createWindowModuleRunner` over any line to the server. */
export function createLineModuleRunner({ line, mapExternal }: LineModuleRunnerOptions) {
  let reloads = Promise.resolve();

  // The dev server folds each result into its reload state (`reloadState`).
  function reportResult(result: SwapResult) {
    line.send({
      type: "custom",
      event: SWAP_RESULT_EVENT,
      data: JSON.stringify(result)
    });
  }

  const log = swapLog(text => line.send({
    type: "custom",
    event: LOG_EVENT,
    data: text
  }));

  // An update that cannot be applied (a component that no longer compiles)
  // is reported and the window goes on with the code it has: an exception
  // here would end it, since it surfaces in a callback WinUI made.
  function reportFailure(error: Error) {
    const isReported = reported.has(error);
    if (!isReported) {
      rollBackSwap({
        modules: collector.pending(),
        error
      });
    }

    log("the hot update failed:", error);
    reportResult({
      kind: SwapResultKind.FAILED,
      reason: error.message
    });
  }

  function notifySwapped() {
    const { files, closures } = collector.take();
    if (files.length === 0) {
      return;
    }

    log(
      formatSwapReport(
          commitSwap({
      modules: files,
      ...closures !== undefined && {
         closures 
      }
    })
        )
    );
    swap.handleSafely({
      type: "custom",
      event: SWAPPED_EVENT,
      data: { files } satisfies SwappedEvent
    });
  }

  // A change no module accepts: the changed file evaluates again in place
  // (its importers see the new exports), instead of the window's entry.
  async function reloadInPlace(triggeredBy: string | undefined) {
    if (triggeredBy === undefined) {
      log("Vite asked for a full reload with no file changed (it dropped its transform cache, as after optimizing dependencies); nothing reloads, and the window keeps its code");
      return;
    }

    const nodes = [...swap.runner.evaluatedModules.getModulesByFile(posixPath(triggeredBy)) ?? []];
    const isUnloaded = nodes.length === 0;
    if (isUnloaded) {
      log(`${triggeredBy} changed: Vite asked for a full reload, but the window has not loaded this file; nothing reloads, and each module takes new settings at its next change`);
      return;
    }

    log(`${triggeredBy} changed: no module accepts it, so it is evaluated again in place instead of a full reload`);
    let failure: Error | undefined;
    for (const node of nodes) {
      swap.runner.evaluatedModules.invalidateModule(node);
      try {
        await swap.runner.import(node.url);
      } catch (error) {
        failure = errorOf(error);
        const isReported = error instanceof Error && reported.has(error);
        if (!isReported) {
          log(`${triggeredBy} could not be swapped in place:`, failure);
        }
      }
    }

    reportResult(
      failure === undefined ? { kind: SwapResultKind.RESET } : {
      kind: SwapResultKind.FAILED,
      reason: failure.message
    }
    );

    notifySwapped();
  }

  // A failed swap is reported once, by the collector, with where it threw; Vite's own
  // "failed to reload" lines for it are left out.
  const collector = createSwapCollector({
    log,
    subject: "the window"
  });
  const { reported } = collector;
  const live = installLiveNode();
  // The comparison code loads on the first revalidation, which a plain edit never needs.
  const loadRevalidation = lazy(() => import("./live/revalidate.ts"));

  // A module that could not be evaluated again keeps its code (`evaluateAgain`),
  // and says why in the run's output and to the app's `onDevLog` listeners.
  async function evaluateAgainKeeping(url: string) {
    const failure = await swap.evaluateAgain(url);
    if (failure === undefined) {
      return true;
    }

    reportKept({
      url,
      failure
    });
    return false;
  }

  function reportKept({ url, failure }: {
    url: string;
    failure: unknown;
  }) {
    const error = errorOf(failure);
    const file = swap.runner.evaluatedModules.getModuleByUrl(url)?.file ?? url;
    if (!reported.has(error)) {
      log(`${file} could not be evaluated again, so it keeps the code it had:`, error);
    }

    reportSwapFailure({
      file,
      detail: error.message
    });
  }

  function nodeOf(url: string) {
    return swap.runner.evaluatedModules.getModuleByUrl(url);
  }

  // The modules the server now answers differently, swapped as one: the
  // package's own code first, all at once, then those that evaluate again in
  // place, then those that accept themselves (a component keeps its HMR),
  // whose update commits the whole swap once; a module that fails keeps its
  // code and the rest still swap. Nothing changed, nothing evaluates again.
  async function revalidate() {
    const { staleModules } = await loadRevalidation();
    const stale = await staleModules(swap.runner);
    if (stale.length === 0) {
      return;
    }

    // A changed hot swap runtime runs every module: the graph is made again on it, with everything else that changed
    const isRuntimeChanged = stale.some(url => isRuntimeFile(nodeOf(url)?.file ?? url));
    const isRebuilt = isRuntimeChanged && await swap.recover("the package's hot swap runtime changed");
    if (isRebuilt) {
      reportResult({ kind: SwapResultKind.RESET });
      notifySwapped();
      return;
    }

    const packageCode = stale.filter(url => {
      const node = nodeOf(url);
      return node !== undefined && isPackageCode(node);
    });
    const failures = await swap.evaluateTogether(packageCode);
    for (const [url, failure] of failures) {
      reportKept({
        url,
        failure
      });
    }

    const remaining = stale.filter(url => !packageCode.includes(url));
    const accepting = remaining.filter(url => swap.runner.hmrClient?.hotModulesMap.has(url) === true);
    const outcomes = packageCode.map(url => !failures.has(url));
    for (const url of remaining.filter(item => !accepting.includes(item))) {
      outcomes.push(await evaluateAgainKeeping(url));
    }

    // A file loaded as two modules rebuilds the graph so that every module runs on one consistent build.
    const copies = duplicateModules(swap.runner);
    if (copies.length > 0) {
      await swap.recover(`a file is loaded as two modules (${copies.join(", ")})`);
    }

    if (accepting.length === 0) {
      const failed = outcomes.filter(isApplied => !isApplied).length;
      reportResult(
        failed === 0 ? { kind: SwapResultKind.RESET } : {
          kind: SwapResultKind.FAILED,
          reason: `${failed} module(s) kept the code they had`
        }
      );
      notifySwapped();
      return;
    }

    // No file changed in the server's eyes, so it asks for no new evaluation by itself.
    for (const url of accepting) {
      const node = nodeOf(url);
      if (node !== undefined) {
        swap.runner.evaluatedModules.invalidateModule(node);
      }
    }

    swap.handleSafely({
      type: "update",
      updates: accepting.map(url => ({
        type: "js-update",
        path: url,
        acceptedPath: url,
        timestamp: Date.now()
      }))
    });
  }

  function deliver(message: unknown) {
    if (!isHotPayload(message)) {
      return;
    }

    const isRevalidation = message.type === "custom" && message.event === LiveEvent.REVALIDATE;
    if (isRevalidation) {
      reloads = reloads.then(revalidate).catch((error: unknown) => reportFailure(errorOf(error)));
      return;
    }

    const isAsset = message.type === "custom" && message.event === LiveEvent.ASSET;
    if (isAsset) {
      const count = live.reloadAsset(String(message.data));
      log(`${String(message.data)} changed: ${count} image(s) read it again`);
      reportResult({ kind: SwapResultKind.APPLIED });
      return;
    }

    const isRebuilt = message.type === "custom" && message.event === LiveEvent.DOTNET;
    if (isRebuilt) {
      try {
        const isReplaced = live.replaceLibrary(String(message.data));
        log(`${String(message.data)} was rebuilt: ${isReplaced ? "its controls are made again" : "no loaded library has that name, so nothing changes until the app is restarted"}`);
        reportResult({ kind: SwapResultKind.APPLIED });
      } catch (error) {
        reportFailure(errorOf(error));
      }

      return;
    }

    const isFullReload = message.type === FULL_RELOAD;
    if (isFullReload) {
      reloads = reloads.then(() => reloadInPlace(message.triggeredBy)).catch((error: unknown) => reportFailure(errorOf(error)));
      return;
    }

    swap.handleSafely(message);
  }

  // Under the dev server, an error nothing caught (thrown in a microtask or a
  // timer during a swap) is reported like a failed swap: left uncaught, it
  // would end the window's thread, and the window would vanish while the dev
  // server ran on, with nothing left to take the next edit.
  function reportThrown(thrown: unknown) {
    const error = errorOf(thrown);
    swap.noteThrown(error);
    reportFailure(error);
  }

  process.on("unhandledRejection", reportThrown);
  process.on("uncaughtException", reportThrown);
  // A component whose new version could not mount (`runtime-patch.ts`): the
  // one on screen stays, and the report says where the new one threw.
  Object.assign(globalThis, {
    [Symbol.for(HOT_UPDATE_FAILED)]: (report: unknown) => log(errorOf(report))
  });
  const swap = createSwapRunner({
    line,
    mapExternal,
    deliver,
    log,
    collector,
    onResult: reportResult,
    onApplied: notifySwapped,
    onFailure: reportFailure,
    onRecovered: reportRecovery
  });

  return {
    get runner() {
      return swap.runner;
    },
    revalidate
  } satisfies WindowModuleRunner;
}
