import { describeError, errorOf } from "#src/vite/compile/diagnostics.js";
import { HOT_UPDATE_FAILED } from "#src/vite/runtime/runtime-patch.js";
import { locationOf, SwappableEvaluator, SwappingModuleRunner } from "#src/vite/hot-swap/swapping-runner.js";
import type { DevSwapReport } from "#src/dev/runtime/swap-report.js";
import { commitSwap, formatSwapReport, noteUnswappable, rollBackSwap } from "#src/dev/runtime/swap-report.js";
import type { Json } from "#src/messaging/json.js";
import { format } from "node:util";
import type { MessagePort } from "node:worker_threads";
import type { HotPayload } from "vite";
import type { HMRLogger, ModuleRunnerTransport } from "vite/module-runner";
import { createNodeImportMeta } from "vite/module-runner";
import { LiveEvent } from "./live/events.ts";
import { installLiveNode } from "./live/node.ts";
import { guardFailedSwaps } from "./failed-swap-guard.ts";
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

// The module server always answers, so an invoke waits without a deadline.
const NO_TIMEOUT = 0;
const FULL_RELOAD = "full-reload";
const AFTER_UPDATE_EVENT = "vite:afterUpdate";

function isHotPayload(value: HotPayload | Json): value is HotPayload {
  return typeof value === "object" && value !== null && "type" in value;
}

function posixPath(file: string) {
  return file.replaceAll("\\", "/");
}

/** Creates the module runner for the window thread, over the port the dev server holds the other end of. */
export function createWindowModuleRunner(port: MessagePort) {
  let handle: ((payload: HotPayload) => void) | null = null;
  let reloads = Promise.resolve();
  const swapped = new Set<string>();
  let closures: DevSwapReport["closures"];
  // A failed swap is reported once, here, with where it threw; Vite's own
  // "failed to reload" lines for it are left out.
  const reported = new WeakSet<Error>();

  // The dev server folds each result into its reload state (`reloadState`).
  function reportResult(result: SwapResult) {
    port.postMessage({
      type: "custom",
      event: SWAP_RESULT_EVENT,
      data: JSON.stringify(result)
    });
  }

  // An error is described by where it is (a compile error's file and line),
  // not dumped with everything it carries.
  function log(...messages: (string | Error)[]) {
    const lines = messages.map(message => message instanceof Error ? describeError(message) : message);
    port.postMessage({
      type: "custom",
      event: LOG_EVENT,
      data: format(...lines)
    });
  }

  // An update that cannot be applied (a component that no longer compiles)
  // is reported and the window goes on with the code it has: an exception
  // here would end it, since it surfaces in a callback WinUI made.
  function reportFailure(error: Error) {
    const isReported = reported.has(error);
    if (!isReported) {
      rollBackSwap({
        modules: [...swapped],
        error
      });
    }

    log("the hot update failed:", error);
    reportResult({
      kind: SwapResultKind.FAILED,
      reason: error.message
    });
  }

  function handleSafely(payload: HotPayload) {
    try {
      Promise.resolve(handle?.(payload)).catch((error: Error) => reportFailure(errorOf(error)));
    } catch (error) {
      reportFailure(errorOf(error));
    }
  }

  function notifySwapped() {
    if (swapped.size === 0) {
      return;
    }

    const files = [...swapped];
    swapped.clear();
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
    closures = undefined;
    handleSafely({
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

    const nodes = [...runner.evaluatedModules.getModulesByFile(posixPath(triggeredBy)) ?? []];
    const isUnloaded = nodes.length === 0;
    if (isUnloaded) {
      log(`${triggeredBy} changed: Vite asked for a full reload, but the window has not loaded this file; nothing reloads, and each module takes new settings at its next change`);
      return;
    }

    log(`${triggeredBy} changed: no module accepts it, so it is evaluated again in place instead of a full reload`);
    let failure: Error | undefined;
    for (const node of nodes) {
      runner.evaluatedModules.invalidateModule(node);
      try {
        await runner.import(node.url);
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

  const live = installLiveNode();
  // The comparison code loads on the first revalidation, which a plain edit never needs.
  const loadRevalidation = lazy(() => import("./live/revalidate.ts"));

  // A module that accepts itself takes the update as any other, so a component
  // keeps its HMR; the rest evaluate again in place.
  async function revalidate() {
    const { staleModules } = await loadRevalidation();
    const stale = await staleModules(runner);
    const accepting = stale.filter(url => runner.hmrClient?.hotModulesMap.has(url) === true);
    if (accepting.length > 0) {
      // No file changed in the server's eyes, so it asks for no new evaluation by itself.
      for (const url of accepting) {
        const node = runner.evaluatedModules.getModuleByUrl(url);
        if (node !== undefined) {
          runner.evaluatedModules.invalidateModule(node);
        }
      }

      handleSafely({
        type: "update",
        updates: accepting.map(url => ({
          type: "js-update",
          path: url,
          acceptedPath: url,
          timestamp: Date.now()
        }))
      });
    }

    for (const url of stale.filter(item => !accepting.includes(item))) {
      const file = runner.evaluatedModules.getModuleByUrl(url)?.file;
      await reloadInPlace(file);
    }
  }

  function deliver(message: HotPayload | Json) {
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

    handleSafely(message);
  }

  process.on("unhandledRejection", error => reportFailure(errorOf(error)));
  // A component whose new version could not mount (`runtime-patch.ts`): the
  // one on screen stays, and the report says where the new one threw.
  Object.assign(globalThis, {
    [Symbol.for(HOT_UPDATE_FAILED)]: (report: unknown) => log(errorOf(report))
  });
  const logger: HMRLogger = {
    debug: log,
    error(message) {
      const isReported = message instanceof Error && reported.has(message);
      if (!isReported) {
        log(message);
      }
    }
  };
  const transport: ModuleRunnerTransport = {
    connect({ onMessage }) {
      handle = onMessage;
      port.on("message", deliver);
    },
    send(payload) {
      port.postMessage(payload);
    },
    timeout: NO_TIMEOUT
  };
  const runner = new SwappingModuleRunner({
    options: {
      transport,
      createImportMeta: createNodeImportMeta,
      hmr: {
        logger
      }
    },
    evaluator: new SwappableEvaluator(),
    listener: {
      onSwapped(file) {
        swapped.add(file);
      },
      onClosures(report) {
        let repointed = closures?.repointed ?? 0;
        for (const item of report.repointed) {
          repointed += item.closures;
        }

        closures = {
          repointed,
          total: (closures?.total ?? 0) + report.sites,
          sites: [...closures?.sites ?? [], ...report.repointed]
        };
        for (const { site, reason } of [...report.kept, ...report.unswappable]) {
          noteUnswappable({
            subject: site,
            reason
          });
        }
      },
      onFailed({ file, error }) {
        const failure = errorOf(error);
        reported.add(failure);
        rollBackSwap({
          modules: [file],
          error: failure
        });
        const location = locationOf({
          file,
          error: failure
        });
        log(`${location}: ${failure.message}\nthe swap was not applied; the window goes on with the code it had`);
      }
    }
  });
  const { hmrClient } = runner;
  if (hmrClient !== undefined) {
    // Vite's own line after a failed update repeats what onFailed said.
    Object.assign(hmrClient, {
      warnFailedUpdate(error: Error, failedPath: string | string[]) {
        if (!reported.has(error)) {
          log(`${String(failedPath)} could not be swapped:`, error);
        }
      }
    });
    guardFailedSwaps({
      hmrClient,
      onResult: reportResult
    });
    hmrClient.customListenersMap.set(AFTER_UPDATE_EVENT, [
      ...hmrClient.customListenersMap.get(AFTER_UPDATE_EVENT) ?? [],
      notifySwapped
    ]);
  }

  return {
    runner,
    revalidate
  } satisfies WindowModuleRunner;
}
