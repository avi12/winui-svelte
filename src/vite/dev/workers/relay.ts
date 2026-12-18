import { reportWorkerFallback } from "#src/dev/attach/dev-log.js";
import { devRegistry } from "#src/dev/runtime/dev-registry.js";
import { commitSwap, formatSwapReport, noteUnswappable, rollBackSwap } from "#src/dev/runtime/swap-report.js";
import type { MessagePort } from "node:worker_threads";
import { LOG_EVENT } from "#src/vite/dev/runner.js";
import type { Peer } from "./link.ts";
import { WorkerEvent } from "./link.ts";
import { linkClosedMessage, parseWorkerReport } from "./reports.ts";

/**
 * The owner's half of a dev worker's hot swap: it relays the worker's module
 * runner to the dev module server over `server`, and feeds each swap the
 * worker reports into this thread's swap report (`onDevSwap`,
 * `onDevSwapRolledBack`), so a listener sees a worker's swap as it sees the
 * window's. When the line to the server closes (its pipe is gone) it tells the
 * worker, and a worker whose source did not load (`source-worker.ts`) is
 * reported to `onDevLog` and the dev run's output, and runs its bundle.
 *
 * @param options - `peer`: the line to the worker; `server`: the line to the module server; `entry`: the worker's name.
 * @returns A function that ends the relay, when the worker has ended.
 */
export function relayWorker({ peer, server, entry }: {
  readonly peer: Peer;
  readonly server: MessagePort;
  readonly entry: string;
}) {
  function say(line: string) {
    server.postMessage({
      type: "custom",
      event: LOG_EVENT,
      data: `${entry} worker: ${line}`
    });
  }

  function applyReport(message: unknown) {
    const report = parseWorkerReport(message);
    if (report === undefined) {
      return false;
    }

    if (report.event === WorkerEvent.FELL_BACK) {
      reportWorkerFallback({
        entry,
        detail: report.data
      });
      say(`runs its bundle: ${report.data}`);
      return true;
    }

    if (report.event === WorkerEvent.ROLLED_BACK) {
      rollBackSwap({
        modules: report.data.modules,
        error: new Error(report.data.message)
      });
      return true;
    }

    const { modules, kept, unswappable, closures } = report.data;
    devRegistry().keptOutcomes.push(...kept);
    for (const item of unswappable) {
      noteUnswappable(item);
    }

    say(
      formatSwapReport(
        commitSwap({
          modules,
          workers: [entry],
          ...closures !== undefined && {
            closures
          }
        })
      )
    );
    return true;
  }

  peer.listen(message => {
    if (!applyReport(message)) {
      server.postMessage(message);
    }
  });
  server.on("message", message => peer.send(message));
  server.once("close", () => peer.send(linkClosedMessage()));
  server.unref();
  return () => server.close();
}
