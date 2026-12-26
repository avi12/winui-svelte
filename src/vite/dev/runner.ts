import { errorOf } from "#src/vite/compile/diagnostics.js";
import { HOT_UPDATE_FAILED } from "#src/vite/runtime/runtime-patch.js";
import type { SwappingModuleRunner } from "#src/vite/hot-swap/swapping-runner.js";
import { commitSwap, formatSwapReport, rollBackSwap } from "#src/dev/runtime/swap-report.js";
import { reportRecovery, reportSwapFailure } from "#src/dev/attach/dev-log.js";
import type { MessagePort } from "node:worker_threads";
import { createDelivery } from "./live/deliver.ts";
import { installLiveNode } from "./live/node.ts";
import type { InstallStart } from "./live/dependencies/install-messages.ts";
import { resultMessage } from "./live/dependencies/install-messages.ts";
import { createSwapCollector } from "./swap/collector.ts";
import { beginInstall, createInstallSwap } from "./swap/install-swap.ts";
import { createSwapRunner } from "./swap/hmr-hooks.ts";
import { swapLog } from "./swap/swap-log.ts";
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

const PRELOAD_MILLISECONDS = 5000;

declare module "vite/types/customEvent.d.ts" {
  interface CustomEventMap {
    [SWAPPED_EVENT]: SwappedEvent;
  }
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
    const isHeld = nodes.some(node => swap.runner.isHeld(node));
    if (isHeld) {
      swap.logOnce(`${triggeredBy} changed: its package cannot change in a running thread, so it goes on as it is until the app's next start`);
      return;
    }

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
  live.bindings.connect({
    log,
    reportResult,
    reportFailure
  });
  // The comparison code loads on the first revalidation, which a plain edit never needs.
  const loadChanges = lazy(() => import("./swap/change/take-changes.ts"));
  // Loaded when the thread is idle, so that an install that replaced the package never hands this thread the dev code of another version
  setTimeout(() => {
    loadChanges().catch(() => undefined);
  }, PRELOAD_MILLISECONDS).unref();

  // A module that could not be evaluated again keeps its code, and says why in
  // the run's output and to the app's `onDevLog` listeners.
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

  const install = createInstallSwap({ send: result => line.send(resultMessage(result)) });

  // The modules the server now answers differently, swapped as one change (`swap/change`); with a
  // transaction, kept only when every thread took its part
  async function revalidate(start?: InstallStart) {
    const transaction = start?.transaction;
    const taken = await install.attempt({
      transaction,
      async take() {
        beginInstall({
          start,
          live,
          runner: swap.runner
        });
        const { takeChanges } = await loadChanges();
        return takeChanges({
          swap,
          log,
          onKept: reportKept,
          saidHeld: new Set(start?.held.map(({ name }) => name)),
          isDeferred: transaction !== undefined
        });
      }
    });
    const isKept = transaction === undefined || await install.settle({
      transaction,
      outcome: taken
    });
    if (!isKept) {
      log("another thread could not take the change, so the window went back to the code it had");
      reportResult({
        kind: SwapResultKind.FAILED,
        reason: "another thread could not take the change, so the window went back to the code it had"
      });
      collector.take();
      return;
    }

    const outcome = taken;
    if (outcome === null) {
      return;
    }

    const { result, undoneBy } = outcome;
    if (undoneBy === undefined) {
      reportResult(result);
      notifySwapped();
      return;
    }

    const isReported = reported.has(undoneBy);
    if (isReported) {
      reportResult(result);
    } else {
      reportFailure(undoneBy);
    }

    collector.take();
  }

  const deliver = createDelivery({
    log,
    live,
    revalidate,
    supersedeInstall: install.supersede,
    finishInstall: install.finish,
    reloadInPlace,
    reportResult,
    reportFailure,
    handle: payload => swap.handleSafely(payload)
  });

  // Under the dev server, an error nothing caught (thrown in a microtask or a
  // timer during a swap) is reported like a failed swap: left uncaught, it
  // would end the window's thread, and the window would vanish while the dev
  // server ran on, with nothing left to take the next edit.
  function reportThrown(thrown: unknown) {
    const error = errorOf(thrown);
    swap.noteThrown(error);
    swap.noteFailure(error);
    reportFailure(error);
  }

  process.on("unhandledRejection", reportThrown);
  process.on("uncaughtException", reportThrown);
  // A component whose new version could not mount (`runtime-patch.ts`): the
  // one on screen stays, and the report says where the new one threw.
  Object.assign(globalThis, {
    [Symbol.for(HOT_UPDATE_FAILED)](report: unknown) {
      const error = errorOf(report);
      log(error);
      swap.noteFailure(error);
    }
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
