import { reportRecovery, reportSwapFailure } from "#src/dev/attach/dev-log.js";
import { hasEntryStarted } from "#src/dev/workers/entry-started.js";
import { commitSwap, rollBackSwap } from "#src/dev/runtime/swap-report.js";
import { finishOf, resultMessage, startOf } from "#src/vite/dev/live/dependencies/install-messages.js";
import type { InstallStart } from "#src/vite/dev/live/dependencies/install-messages.js";
import { isHotPayload } from "#src/vite/dev/live/deliver.js";
import { LiveEvent } from "#src/vite/dev/live/events.js";
import { resourceLine } from "#src/vite/dev/live/resources/pri-follow.js";
import { installLiveNode } from "#src/vite/dev/live/node.js";
import { errorOf } from "#src/vite/compile/diagnostics.js";
import { LOG_EVENT } from "#src/vite/dev/runner.js";
import type { SwapResult } from "#src/vite/dev/swap/state/swap-result.js";
import { SwapResultKind } from "#src/vite/dev/swap/state/swap-result.js";
import { createSwapCollector } from "#src/vite/dev/swap/collector.js";
import { beginInstall, createInstallSwap } from "#src/vite/dev/swap/install-swap.js";
import { createSwapRunner } from "#src/vite/dev/swap/hmr-hooks.js";
import { swapLog } from "#src/vite/dev/swap/swap-log.js";
import type { HotPayload } from "vite";
import type { Peer } from "./link.ts";
import { rolledBackMessage, swappedMessage } from "./reports.ts";


const INVOKE_EVENT = "vite:invoke";
const REQUEST_PREFIX = "send:";
const RESPONSE_PREFIX = "response:";
const PRELOAD_MILLISECONDS = 5000;

function invokeIdOf(message: unknown) {
  const isInvoke = typeof message === "object" && message !== null && "event" in message && message.event === INVOKE_EVENT && "data" in message;
  if (!isInvoke) {
    return undefined;
  }

  const { data } = message;
  const id: unknown = typeof data === "object" && data !== null && "id" in data ? data.id : undefined;
  return typeof id === "string" ? id : undefined;
}

function posixPath(file: string) {
  return file.replaceAll("\\", "/");
}

/**
 * The module runner of a dev worker (a thread or a child process): it loads
 * the entry's modules from the dev module server over `peer`, applies the
 * server's hot updates in place, and tells the owner what each swap did. A
 * call that is running goes on with the code it started with; the next call
 * runs the new code.
 *
 * @param peer - The line to the owner, which relays it to the dev module server.
 * @returns What loads the worker's entry.
 */
export function createWorkerModuleRunner(peer: Peer) {
  const live = installLiveNode();
  let reloads = Promise.resolve();
  // The files of the update being applied, for a failure that names none (a module that no longer compiles)
  let updating: string[] = [];
  let lastRolledBack: string | undefined;
  // The thread stays alive while the server owes an answer, never for the line alone
  let pendingInvokes = 0;

  const log = swapLog(line => peer.send({
    type: "custom",
    event: LOG_EVENT,
    data: line
  }));
  live.bindings.connect({
    log,
    reportResult: () => undefined,
    reportFailure
  });

  const collector = createSwapCollector({
    log,
    subject: "the worker",
    onRolledBack({ file, error }) {
      lastRolledBack = error.message;
      peer.send(
        rolledBackMessage({
          modules: [file],
          message: error.message
        })
      );
    }
  });
  const { reported } = collector;
  const install = createInstallSwap({ send: result => peer.send(resultMessage(result)) });

  // A failure the collector did not see (a change that threw outside an evaluation)
  function reportFailure(error: Error) {
    const isReported = reported.has(error);
    if (isReported) {
      return;
    }

    const modules = collector.pending();
    rollBackSwap({
      modules,
      error
    });
    log("the hot update failed:", error);
    peer.send(
      rolledBackMessage({
        modules,
        message: error.message
      })
    );
  }

  function notifySwapped() {
    const { files, closures } = collector.take();
    if (files.length === 0) {
      return;
    }

    const report = commitSwap({
      modules: files,
      ...closures !== undefined && {
        closures
      }
    });
    peer.send(
      swappedMessage({
        modules: [...report.modules],
        kept: [...report.kept],
        unswappable: [...report.unswappable],
        ...report.closures !== undefined && {
          closures: {
            repointed: report.closures.repointed,
            total: report.closures.total,
            sites: [...report.closures.sites]
          }
        }
      })
    );
  }

  // A change no module accepts: the changed file evaluates again in place. A
  // file this worker never loaded is none of its business.
  async function reloadInPlace(triggeredBy: string | undefined) {
    const nodes = triggeredBy === undefined ? [] : [...swap.runner.evaluatedModules.getModulesByFile(posixPath(triggeredBy)) ?? []];
    for (const node of nodes.filter(item => !swap.runner.isHeld(item))) {
      swap.runner.evaluatedModules.invalidateModule(node);
      await swap.runner.import(node.url);
    }

    notifySwapped();
  }

  // A rebuilt package, or a server that restarted, reaches a worker as it
  // reaches a window (`swap/change`): what differs swaps as one change, and
  // an app module that did not change never runs again.
  // Loaded when the thread is idle, so that an install that replaced the package never hands this thread the dev code of another version
  setTimeout(() => {
    import("#src/vite/dev/swap/change/take-changes.js").catch(() => undefined);
  }, PRELOAD_MILLISECONDS).unref();
  async function takeRebuild(start?: InstallStart) {
    const transaction = start?.transaction;
    const taken = await install.attempt({
      transaction,
      async take() {
        beginInstall({
          start,
          live,
          runner: swap.runner
        });
        const { takeChanges } = await import("#src/vite/dev/swap/change/take-changes.js");
        return takeChanges({
          swap,
          log,
          saidHeld: new Set(start?.held.map(({ name }) => name)),
          isDeferred: transaction !== undefined,
          onKept({ url, failure }) {
            reportSwapFailure({
              file: swap.runner.evaluatedModules.getModuleByUrl(url)?.file ?? url,
              detail: errorOf(failure).message
            });
          }
        });
      }
    });
    const isKept = transaction === undefined || await install.settle({
      transaction,
      outcome: taken
    });
    if (!isKept) {
      log("another thread could not take the change, so the worker went back to the code it had");
      collector.take();
      return;
    }

    const outcome = taken;
    if (outcome?.undoneBy === undefined) {
      notifySwapped();
      return;
    }

    reportFailure(outcome.undoneBy);
    collector.take();
  }

  // The window's images and C# libraries are the process's: this thread's copies read again as the window's do
  function deliverLive(message: HotPayload) {
    const isAsset = message.type === "custom" && message.event === LiveEvent.ASSET;
    if (isAsset) {
      log(`${String(message.data)} changed: ${live.reloadAsset(String(message.data))} image(s) read it again`);
      return true;
    }

    const isResource = message.type === "custom" && message.event === LiveEvent.RESOURCE;
    if (isResource) {
      log(resourceLine(String(message.data)));
      return true;
    }

    const isRebuilt = message.type === "custom" && message.event === LiveEvent.DOTNET;
    if (!isRebuilt) {
      return false;
    }

    try {
      const isReplaced = live.replaceLibrary(String(message.data));
      log(`${String(message.data)} was rebuilt: ${isReplaced ? "its controls are made again" : "no loaded library has that name, so nothing changes until the app is restarted"}`);
    } catch (error) {
      reportFailure(errorOf(error));
    }

    return true;
  }

  function deliver(message: unknown) {
    if (invokeIdOf(message)?.startsWith(RESPONSE_PREFIX) === true) {
      pendingInvokes -= 1;
      peer.hold(pendingInvokes > 0);
    }

    if (!isHotPayload(message)) {
      return;
    }

    // A finished rebuild of the package (`live/package-build.ts`), taken as one batch.
    const isRevalidation = message.type === "custom" && message.event === LiveEvent.REVALIDATE;
    if (isRevalidation) {
      const start = startOf(message.data);
      // At once, not in the queue: a decision of a server that is gone is what the queue would otherwise wait for
      if (start !== undefined) {
        install.supersede(start);
      }

      reloads = reloads.then(() => takeRebuild(start)).catch((error: unknown) => reportFailure(errorOf(error)));
      return;
    }

    const isDecision = message.type === "custom" && message.event === LiveEvent.INSTALL_FINISH;
    const finish = isDecision ? finishOf(message.data) : undefined;
    if (finish !== undefined) {
      install.finish(finish);
      return;
    }

    if (deliverLive(message)) {
      return;
    }

    if (message.type === "full-reload") {
      reloads = reloads.then(() => reloadInPlace(message.triggeredBy)).catch((error: unknown) => reportFailure(errorOf(error)));
      return;
    }

    if (message.type === "update") {
      updating = message.updates.map(update => swap.runner.evaluatedModules.getModuleByUrl(update.path)?.file ?? update.path);
    }

    swap.handleSafely(message);
  }

  // A swap that failed before the module evaluated (it did not compile), which the collector never sees
  // A swap reached the running code: from then on its throws are a swap's
  let hasSwapped = false;
  function onSwapResult(result: SwapResult) {
    hasSwapped = true;
    const isUnreported = result.kind === SwapResultKind.FAILED && result.reason !== lastRolledBack;
    if (isUnreported) {
      const error = new Error(result.reason);
      rollBackSwap({
        modules: updating,
        error
      });
      peer.send(
        rolledBackMessage({
          modules: updating,
          message: error.message
        })
      );
    }
  }

  const swap = createSwapRunner({
    line: {
      send(payload) {
        if (invokeIdOf(payload)?.startsWith(REQUEST_PREFIX) === true) {
          pendingInvokes += 1;
          peer.hold(true);
        }

        peer.send(payload);
      },
      listen: handler => peer.listen(handler)
    },
    deliver,
    log,
    collector,
    onResult: onSwapResult,
    onApplied: notifySwapped,
    onFailure: reportFailure,
    onRecovered: reportRecovery
  });

  // Once the entry has loaded, an error nothing caught (thrown by swapped code
  // in a timer or a promise) is reported like a failed swap, as in the
  // window's runner: left uncaught it would end the worker, a dev background
  // with it, and the window it hosts would close. Before, a failure still
  // ends it, so an entry that cannot load starts again at the next save. The
  // handlers go in now: the background's import resolves only when its
  // `main` returns, which a long-running app never does, so a guard put in
  // after the import never guarded the background at all; a swap, or the
  // background's `main` starting, is the sign it loaded.
  let isLoaded = false;
  function onUncaught(error: unknown) {
    const isGuarded = isLoaded || hasSwapped || hasEntryStarted();
    if (isGuarded) {
      const thrown = errorOf(error);
      swap.noteFailure(thrown);
      reportFailure(thrown);
      return;
    }

    console.error(error);
    process.exit(1);
  }

  process.on("unhandledRejection", onUncaught);
  process.on("uncaughtException", onUncaught);

  return {
    /** Loads a module through the runner of now (a rebuilt module graph has a new one). */
    async import(url: string) {
      const loaded = await swap.runner.import(url);
      isLoaded = true;
      return loaded;
    }
  };
}
