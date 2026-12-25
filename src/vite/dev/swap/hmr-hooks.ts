import { describeError, errorOf } from "#src/vite/compile/diagnostics.js";
import { holdOrphans } from "#src/window/host/orphan-hold.js";
import { SwappableEvaluator, SwappingModuleRunner } from "#src/vite/hot-swap/swapping-runner.js";
import type { SwapListener } from "#src/vite/hot-swap/swapping-runner.js";
import { duplicateModules, isInconsistentFailure, rebuildGraph } from "#src/vite/dev/swap/recovery.js";
import { applyChange } from "#src/vite/dev/swap/change/apply-change.js";
import type { ChangeOptions, ChangeOutcome } from "#src/vite/dev/swap/change/apply-change.js";
import { holdPackages } from "#src/vite/dev/swap/change/hold-packages.js";
import { endOnSettle } from "#src/vite/dev/swap/change/end-on-settle.js";
import { createSaveTracker } from "#src/vite/dev/swap/change/save-tracker.js";
import { createOpenChange } from "#src/vite/dev/swap/change/open-change.js";
import { applyUpdate, hookSwaps, swapLogger } from "#src/vite/dev/swap/client-hooks.js";
import { takeCurrentCode } from "#src/vite/dev/swap/current-code.js";
import { forgetPrunedModules } from "#src/vite/dev/swap/pruned-modules.js";
import { createFailedUpdates } from "#src/vite/dev/swap/failed-updates.js";
import type { createSwapCollector } from "#src/vite/dev/swap/collector.js";
import type { SwapResult } from "#src/vite/dev/swap/state/swap-result.js";
import { format } from "node:util";
import type { HotPayload } from "vite";
import type { ModuleRunnerTransport } from "vite/module-runner";
import { createNodeImportMeta } from "vite/module-runner";

const INVOKE_EVENT = "vite:invoke";

/** What a runner logs: an error is described by where it is (a compile error's file and line), not dumped with everything it carries. */
export type SwapLog = ReturnType<typeof swapLog>;

// A stack frame in a Svelte component: the file, before its line and column.
const COMPONENT_EXTENSION = ".svelte";

const COMPONENT_FRAME = /(?<file>[A-Za-z]:\/[^\s():]+\.svelte):\d+:\d+/gu;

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

const NO_TIMEOUT = 0;

/** The line a runner talks to the dev module server over: a window's port, or a dev worker's line to its owner. */
export interface RunnerLine {
  send(payload: unknown): void;

  /** Calls `handler` with each message of the server. */
  listen(handler: (message: unknown) => void): void;
}

/** What a runner's recovery says it did (`recovery.ts`). */
export interface RecoveryReport {
  /** Why the module graph was rebuilt. */
  readonly reason: string;
  /** What the rebuild failed with: the thread then keeps the modules it had. */
  readonly error?: Error;
}

/** What `createSwapRunner` returns. */
export type SwapRunner = ReturnType<typeof createSwapRunner>;

/**
 * The module runner of a window or a dev worker: modules swap in place, the
 * collector gathers what each swap did, a failed swap ends in a result
 * (`onResult`, never a throw) and `onApplied` runs after each applied update.
 * Vite's own line after a failed update is dropped when the collector already said it.
 * A swap that leaves the thread inconsistent (`recovery.ts`) rebuilds its
 * module graph in a new runner, which then serves every later update;
 * `onRecovered` hears of each rebuild.
 *
 * @returns The current runner (`runner`, which a rebuild replaces), `recover`,
 * which rebuilds on demand, and `handleSafely`, which gives the runner a hot
 * payload and sends a failure to `onFailure`.
 */
export function createSwapRunner({ line, deliver, log, collector, onResult, onApplied, onFailure, onRecovered, mapExternal }: {
  readonly line: RunnerLine;
  /** Where an external module loads from, by the URL the server gave (`SwappableEvaluator`). */
  readonly mapExternal?: ((url: string) => string) | undefined;
  readonly deliver: (message: unknown) => void;
  readonly log: SwapLog;
  readonly collector: ReturnType<typeof createSwapCollector>;
  readonly onResult: (result: SwapResult) => void;
  readonly onApplied: () => void;
  readonly onFailure: (error: Error) => void;
  readonly onRecovered?: (report: RecoveryReport) => void;
}) {
  const { reported } = collector;
  type Handler = (payload: HotPayload) => unknown;
  // The current runner's handler, and while a rebuild runs the new runner's,
  // which answers only its own requests: an update waits for the rebuild.
  let handle: Handler | null = null;
  let rebuilding: Handler | null = null;
  let connected: Handler | null = null;
  const held: HotPayload[] = [];
  const failedUpdates = createFailedUpdates();
  let isRecovering = false;
  let recoveries = Promise.resolve();
  // A runner a failed rebuild dropped may still finish what it had begun
  // (a dynamic import); it no longer speaks for the thread.
  const discarded = new WeakSet<SwappingModuleRunner>();
  const saves = createSaveTracker();
  const change = createOpenChange({ isSaveInFlight: () => saves.isInFlight });
  const loggedOnce = new Set<string>();

  function listenerOf(owner: () => SwappingModuleRunner) {
    function isHeard() {
      return !discarded.has(owner());
    }

    const heard: SwapListener = {
      onSwapped(file) {
        if (isHeard()) {
          collector.listener.onSwapped(file);
        }
      },
      onClosures(report) {
        if (isHeard()) {
          collector.listener.onClosures?.(report);
        }
      },
      onFailed(failure) {
        if (!isHeard()) {
          return;
        }

        collector.listener.onFailed(failure);
        change.fail({
          file: failure.file,
          error: errorOf(failure.error)
        });

        // A change that fails is taken back whole, which leaves the thread as it was
        const isInconsistent = !change.isOpen && isInconsistentFailure(failure);
        if (isInconsistent) {
          schedule(`${failure.file} failed while it swapped: ${errorOf(failure.error).message}`);
        }
      }
    };
    return heard;
  }

  function createRunner() {
    const transport: ModuleRunnerTransport = {
      connect({ onMessage }) {
        connected = onMessage;
      },
      // A returned value would be taken for a promise
      send(payload) {
        line.send(payload);
      },
      // The module server always answers, so an invoke waits without a deadline.
      timeout: NO_TIMEOUT
    };
    const created: SwappingModuleRunner = new SwappingModuleRunner({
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
      listener: listenerOf(() => created)
    });
    takeCurrentCode(created);
    holdPackages(created);
    const { hmrClient } = created;
    if (hmrClient !== undefined) {
      forgetPrunedModules({
        hmrClient,
        evaluatedModules: created.evaluatedModules
      });
      hookSwaps({
        hmrClient,
        log,
        reported,
        onResult(result) {
          if (!change.takeResult(result)) {
            onResult(result);
          }
        },
        onApplied() {
          if (change.isOpen) {
            return;
          }

          onApplied();
          checkDuplicates();
        }
      });
    }

    return created;
  }

  let runner: SwappingModuleRunner = createRunner();
  handle = connected;
  line.listen(deliver);

  // The copies a rebuild could not drop, because a module on disk still
  // imports them: a rebuild for those again would change nothing.
  let lastingCopies = "";

  function checkDuplicates() {
    const copies = duplicateModules(runner).join(", ");
    const isNew = copies !== "" && copies !== lastingCopies;
    if (isNew) {
      schedule(`a file is loaded as two modules (${copies})`);
    }
  }

  async function rebuild(reason: string) {
    if (isRecovering) {
      return false;
    }

    isRecovering = true;
    const previous = runner;
    log(`rebuilding the module graph in place, its state kept: ${reason}`);
    const fresh = createRunner();
    rebuilding = connected;
    // The windows its components unmount wait for the remount to adopt them
    const releaseOrphans = holdOrphans();
    try {
      await rebuildGraph({
        previous,
        fresh
      });
    } catch (error) {
      rebuilding = null;
      replayHeld();
      discarded.add(fresh);
      await fresh.close();
      const failure = withCause(errorOf(error));
      log("the module graph could not be rebuilt, so the thread keeps the modules it had:", failure);
      onRecovered?.({
        reason,
        error: failure
      });
      return false;
    } finally {
      isRecovering = false;
      releaseOrphans();
    }

    runner = fresh;
    discarded.add(previous);
    lastingCopies = duplicateModules(fresh).join(", ");
    handle = rebuilding;
    rebuilding = null;
    replayHeld();
    await previous.close();
    log(`the module graph was rebuilt in place (${reason})`);
    onRecovered?.({ reason });
    return true;
  }

  // The rebuild's own error names the module; what it failed with is its cause.
  function withCause(error: Error) {
    const { cause } = error;
    return cause instanceof Error ? new Error(`${error.message}: ${cause.message}`, { cause }) : error;
  }

  function deliverTo({ handler, payload }: {
    handler: Handler | null;
    payload: HotPayload;
  }) {
    const endSave = payload.type === "update" ? saves.begin() : undefined;
    function failed(error: unknown) {
      endSave?.();
      failedUpdates.note(payload);
      onFailure(errorOf(error));
    }

    try {
      Promise.resolve(handler?.(payload)).then(() => {
        endSave?.();
        const retry = failedUpdates.retryAfter(payload);
        if (retry !== null) {
          deliverTo({
            handler: handle,
            payload: retry
          });
        }
      }, failed);
    } catch (error) {
      failed(error);
    }
  }

  function replayHeld() {
    for (const payload of held.splice(0)) {
      deliverTo({
        handler: handle,
        payload
      });
    }
  }

  async function applyAsOne(options: Pick<ChangeOptions, "changes" | "onKept" | "isDeferred">) {
    change.open();
    let isSettling = false;
    try {
      const outcome: ChangeOutcome = await applyChange({
        ...options,
        runner,
        open: change,
        async update(payload) {
          await applyUpdate({
            hmrClient: runner.hmrClient,
            payload
          }).catch((error: unknown) => {
            const failure = errorOf(error);
            log("the hot update failed:", failure);
            change.fail({ error: failure });
          });
          const retry = failedUpdates.retryAfter(payload);
          if (retry !== null) {
            held.push(retry);
          }
        }
      });
      isSettling = outcome.settle !== undefined;
      return endOnSettle({
        outcome,
        end() {
          change.close();
          replayHeld();
        }
      });
    } finally {
      if (!isSettling) {
        change.close();
        replayHeld();
      }
    }
  }

  // After the update in flight, never inside it, and one rebuild at a time.
  function schedule(reason: string) {
    if (isRecovering) {
      return;
    }

    recoveries = recoveries.then(() => new Promise(resolve => setImmediate(resolve))).then(() => rebuild(reason)).then(() => undefined, (error: unknown) => onFailure(errorOf(error)));
  }

  return {
    /**
     * Marks the loaded components an uncaught error's stack runs through, so
     * the next update that applies sends their updates again.
     */
    noteThrown(error: Error) {
      const files = new Set([...(error.stack ?? "").matchAll(COMPONENT_FRAME)].map(match => match.groups?.["file"] ?? ""));
      // A component that threw while it rendered is torn out of its parent, so
      // the parents render again too, which makes it anew.
      const modules = runner.evaluatedModules;
      for (const file of files) {
        for (const node of modules.getModulesByFile(file) ?? []) {
          const parents = [...node.importers].flatMap(id => modules.getModuleById(id) ?? []).filter(parent => parent.file.endsWith(COMPONENT_EXTENSION));
          for (const broken of [node, ...parents]) {
            failedUpdates.noteBroken(broken.url);
          }
        }
      }
    },
    /** The runner that serves the thread now; a rebuild replaces it. */
    get runner() {
      return runner;
    },
    /** Notes an error that reached no update (a mount that failed): a change being applied is then taken back. */
    noteFailure(error: Error) {
      change.fail({ error });
    },
    /** The version of a held package (`change/held-packages.ts`) this thread runs, where it is known. */
    heldVersion: (name: string) => runner.heldVersions.get(name),
    /** Logs a line that would say the same again at each update. */
    logOnce(text: string) {
      if (!loggedOnce.has(text)) {
        loggedOnce.add(text);
        log(text);
      }
    },
    /**
     * Applies what the server answers differently as one change
     * (`change/apply-change.ts`), after any rebuild already under way; the
     * updates that arrive meanwhile wait for it.
     */
    applyChange(options: Pick<ChangeOptions, "changes" | "onKept" | "isDeferred">) {
      const applied = recoveries.then(() => applyAsOne(options));
      recoveries = applied.then(() => undefined, () => undefined);
      return applied;
    },
    /** Rebuilds the module graph in place (`recovery.ts`), after any rebuild already under way; resolves whether it applied. */
    recover(reason: string) {
      const rebuilt = recoveries.then(() => rebuild(reason));
      recoveries = rebuilt.then(() => undefined, () => undefined);
      return rebuilt;
    },
    handleSafely(payload: HotPayload) {
      const isAnswer = payload.type === "custom" && payload.event === INVOKE_EVENT;
      if (isAnswer) {
        deliverTo({
          handler: rebuilding,
          payload
        });
      }

      const isWaiting = !isAnswer && (rebuilding !== null || change.isOpen);
      if (isWaiting) {
        held.push(payload);
        return;
      }

      deliverTo({
        handler: handle,
        payload
      });
    }
  };
}
