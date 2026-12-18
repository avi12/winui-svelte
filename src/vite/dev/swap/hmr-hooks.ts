import { describeError, errorOf } from "#src/vite/compile/diagnostics.js";
import { SwappableEvaluator, SwappingModuleRunner } from "#src/vite/hot-swap/swapping-runner.js";
import { guardFailedSwaps } from "#src/vite/dev/failed-swap-guard.js";
import type { createSwapCollector } from "#src/vite/dev/swap/collector.js";
import type { SwapResult } from "#src/vite/dev/swap/state/swap-result.js";
import { format } from "node:util";
import type { HotPayload } from "vite";
import type { HMRLogger, ModuleRunner, ModuleRunnerTransport } from "vite/module-runner";
import { createNodeImportMeta } from "vite/module-runner";

const AFTER_UPDATE_EVENT = "vite:afterUpdate";

type HmrClient = NonNullable<ModuleRunner["hmrClient"]>;

/** What a runner logs: an error is described by where it is (a compile error's file and line), not dumped with everything it carries. */
export type SwapLog = ReturnType<typeof swapLog>;

/**
 * The runner's log function over `send`, which carries one formatted line to
 * the dev server (a worker's own stderr goes through its owner, which may be
 * busy or gone).
 */
export function swapLog(send: (line: string) => void) {
  return (...messages: (string | Error)[]) => {
    const lines = messages.map(message => message instanceof Error ? describeError(message) : message);
    send(format(...lines));
  };
}

/** Vite's HMR logger over `log`; an error the collector already reported is left out. */
function swapLogger({ log, reported }: {
  readonly log: SwapLog;
  readonly reported: WeakSet<Error>;
}) {
  const logger: HMRLogger = {
    debug: log,
    error(message) {
      const isReported = message instanceof Error && reported.has(message);
      if (!isReported) {
        log(message);
      }
    }
  };
  return logger;
}

function hookSwaps({ hmrClient, log, reported, onResult, onApplied }: {
  readonly hmrClient: HmrClient;
  readonly log: SwapLog;
  readonly reported: WeakSet<Error>;
  readonly onResult: (result: SwapResult) => void;
  readonly onApplied: () => void;
}) {
  Object.assign(hmrClient, {
    warnFailedUpdate(error: Error, failedPath: string | string[]) {
      if (!reported.has(error)) {
        log(`${String(failedPath)} could not be swapped:`, error);
      }
    }
  });
  guardFailedSwaps({
    hmrClient,
    onResult
  });
  hmrClient.customListenersMap.set(AFTER_UPDATE_EVENT, [
    ...hmrClient.customListenersMap.get(AFTER_UPDATE_EVENT) ?? [],
    onApplied
  ]);
}

const NO_TIMEOUT = 0;

/** The line a runner talks to the dev module server over: a window's port, or a dev worker's line to its owner. */
export interface RunnerLine {
  send(payload: unknown): void;

  /** Calls `handler` with each message of the server. */
  listen(handler: (message: unknown) => void): void;
}

/**
 * The module runner of a window or a dev worker: modules swap in place, the
 * collector gathers what each swap did, a failed swap ends in a result
 * (`onResult`, never a throw) and `onApplied` runs after each applied update.
 * Vite's own line after a failed update is dropped when the collector already said it.
 *
 * @returns The runner, and `handleSafely`, which gives it a hot payload and sends a failure to `onFailure`.
 */
export function createSwapRunner({ line, deliver, log, collector, onResult, onApplied, onFailure, mapExternal }: {
  readonly line: RunnerLine;
  /** Where an external module loads from, by the URL the server gave (`SwappableEvaluator`). */
  readonly mapExternal?: ((url: string) => string) | undefined;
  readonly deliver: (message: unknown) => void;
  readonly log: SwapLog;
  readonly collector: ReturnType<typeof createSwapCollector>;
  readonly onResult: (result: SwapResult) => void;
  readonly onApplied: () => void;
  readonly onFailure: (error: Error) => void;
}) {
  const { reported } = collector;
  let handle: ((payload: HotPayload) => unknown) | null = null;
  const transport: ModuleRunnerTransport = {
    connect({ onMessage }) {
      handle = onMessage;
      line.listen(deliver);
    },
    // A returned value would be taken for a promise
    send(payload) {
      line.send(payload);
    },
    // The module server always answers, so an invoke waits without a deadline.
    timeout: NO_TIMEOUT
  };
  const runner = new SwappingModuleRunner({
    options: {
      transport,
      createImportMeta: createNodeImportMeta,
      hmr: {
        logger: swapLogger({
          log,
          reported
        })
      }
    },
    evaluator: new SwappableEvaluator(mapExternal),
    listener: collector.listener
  });
  const { hmrClient } = runner;
  if (hmrClient !== undefined) {
    hookSwaps({
      hmrClient,
      log,
      reported,
      onResult,
      onApplied
    });
  }

  return {
    runner,
    /** Evaluates a loaded module again, or keeps the evaluation it had (`SwappingModuleRunner.evaluateAgain`). */
    evaluateAgain: (url: string) => runner.evaluateAgain(url),
    handleSafely(payload: HotPayload) {
      try {
        Promise.resolve(handle?.(payload)).catch((error: unknown) => onFailure(errorOf(error)));
      } catch (error) {
        onFailure(errorOf(error));
      }
    }
  };
}
